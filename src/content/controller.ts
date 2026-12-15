import { splitCueText } from '../core/captions/segment';
import { findActiveCue } from '../core/captions/sync';
import {
  isExtensionContextAlive,
  isInvalidatedError,
  markExtensionContextInvalidated,
  onExtensionContextInvalidated,
} from '../core/extension-context';
import { toPublicSettings } from '../core/settings';
import type { Cue } from '../core/types';
import { createSavedWord } from '../core/words';
import { ja } from '../i18n/ja';
import type { Platform } from '../platforms/types';
import {
  closeYouTubeCaptionBridge,
  postYouTubePresence,
} from '../platforms/youtube/bridge';
import { dualsubsLog } from '../platforms/youtube/log';
import { canonicalWatchUrl } from '../platforms/youtube/url';
import { loadSettings } from '../storage/settings-store';
import { addWord } from '../storage/words-store';
import { SubtitleOverlay, type SubtitleStyle } from './overlay';
import { bindPlayback } from './playback';
import { punctuateAsrWords } from './punctuate-client';
import { requestTranslations } from './translate-client';

const CHUNK_SIZE = 24;

export function startPlatform(platform: Platform): void {
  platform.ensurePageStyle();
  let session = 0;
  let stopClock: (() => void) | null = null;
  let cues: Cue[] = [];
  let translations = new Map<string, string>();
  let trackLang = 'en';
  let targetLang = 'ja';
  let sentenceBreaks = true;
  let videoId = '';
  let video: HTMLVideoElement | null = null;
  let lastTimeMs = 0;
  let loading = false;
  let adWasPlaying = false;

  const overlay = new SubtitleOverlay({
    onPause: () => video?.pause(),
    onResume: () => {
      void video?.play();
    },
    onLookup: async (word, sentence) => {
      const response = await requestTranslations({
        texts: [word],
        contexts: [sentence],
        sourceLang: trackLang,
        targetLang,
        mode: 'word',
      });
      const error = response.errors[0];
      if (error) throw new Error(error);
      return response.translations[0] ?? '';
    },
    onSave: async (payload) => {
      if (!videoId) throw new Error(ja.translateFailed);
      const timestampSec = video ? video.currentTime : lastTimeMs / 1000;
      await addWord(
        createSavedWord({
          ...payload,
          videoId,
          videoUrl: canonicalWatchUrl(videoId),
          timestampSec,
          sourceLang: trackLang,
          targetLang,
        }),
      );
    },
  });

  const paint = () => {
    if (platform.isAdPlaying()) {
      overlay.setAdMode(true);
      return;
    }
    overlay.setAdMode(false);
    const cue = findActiveCue(cues, lastTimeMs);
    overlay.setCue(cue, cue ? (translations.get(cue.id) ?? null) : null);
  };

  const boot = debounce(() => {
    void (async () => {
      const token = ++session;
      loading = true;
      try {
        stopClock?.();
        stopClock = null;
        cues = [];
        translations = new Map();
        const url = new URL(location.href);
        const nextVideoId = platform.matches(url)
          ? platform.getVideoId(url)
          : null;
        if (!nextVideoId) {
          overlay.unmount();
          platform.hideNativeSubtitles(false);
          video = null;
          videoId = '';
          return;
        }

        const settings = toPublicSettings(await loadSettings());
        if (token !== session) return;
        if (!settings.enabled) {
          overlay.unmount();
          platform.hideNativeSubtitles(false);
          return;
        }

        const nextVideo = await waitFor(() => platform.getVideoElement(), 8000);
        const container = platform.getContainer();
        if (token !== session) return;
        if (!nextVideo || !container) {
          platform.hideNativeSubtitles(false);
          return;
        }

        video = nextVideo;
        videoId = nextVideoId;
        targetLang = settings.targetLang;
        trackLang = settings.sourceLang === 'auto' ? 'en' : settings.sourceLang;
        overlay.unmount();
        platform.hideNativeSubtitles(false);

        const result = await platform.loadCaptions(
          nextVideoId,
          settings.sourceLang,
          settings.targetLang,
        );
        if (token !== session) return;
        if (
          !result.ok &&
          (result.reason === 'target-language' ||
            result.reason === 'audio-target' ||
            result.reason === 'unsupported-language')
        ) {
          if (result.reason === 'audio-target') {
            dualsubsLog('audio is in target language; skipped');
          } else if (result.reason === 'unsupported-language') {
            dualsubsLog('no English/Spanish captions; skipped');
          } else {
            dualsubsLog('captions are in target language; hidden');
          }
          overlay.unmount();
          platform.hideNativeSubtitles(false);
          return;
        }
        if (!result.ok) {
          if (result.reason === 'not-ready' && platform.isAdPlaying()) {
            overlay.unmount();
            platform.hideNativeSubtitles(false);
            return;
          }
          overlay.mount(container, subtitleStyle(settings, trackLang));
          dualsubsLog('captions unavailable', result.reason, result.message);
          overlay.setNotice(null);
          overlay.setStatus(result.message);
          platform.hideNativeSubtitles(false);
          return;
        }
        dualsubsLog(
          'captions ready',
          result.languageCode,
          `${result.cues.length} cues`,
        );

        cues = result.cues;
        if (
          result.trackKind === 'asr' &&
          settings.punctuateAsr &&
          result.timedWords &&
          result.timedWords.length > 0
        ) {
          const refined = await punctuateAsrWords(result.timedWords);
          if (token !== session) return;
          if (refined) {
            cues = refined;
            dualsubsLog('asr punctuation applied', `${cues.length} cues`);
          } else {
            dualsubsLog('asr punctuation fell back to pause segmentation');
          }
        }
        if (token !== session || cues.length === 0) {
          overlay.unmount();
          platform.hideNativeSubtitles(false);
          return;
        }
        trackLang = result.languageCode;
        sentenceBreaks = settings.sentenceBreaks;
        overlay.mount(container, subtitleStyle(settings, trackLang));
        overlay.setNotice(result.notice ?? null);
        overlay.setStatus(null);
        platform.hideNativeSubtitles(true);
        lastTimeMs = nextVideo.currentTime * 1000;
        paint();
        void translateCues(
          cues,
          translations,
          trackLang,
          settings.targetLang,
          sentenceBreaks,
          lastTimeMs,
          () => token === session,
          paint,
        );

        stopClock = bindPlayback(nextVideo, (timeMs) => {
          if (token !== session) return;
          lastTimeMs = timeMs;
          paint();
        });
      } catch (error) {
        if (!isInvalidatedError(error) && isExtensionContextAlive()) {
          dualsubsLog('caption boot failed', error);
        }
      } finally {
        if (token === session) loading = false;
      }
    })();
  }, 160);

  const syncAd = () => {
    const playing = platform.isAdPlaying();
    if (playing) {
      adWasPlaying = true;
      overlay.setAdMode(true);
      return;
    }
    if (!adWasPlaying) return;
    adWasPlaying = false;
    overlay.setAdMode(false);
    if (cues.length === 0 && !loading) boot();
    else paint();
  };

  let observedPlayer: Element | null = null;
  let adObserver: MutationObserver | null = null;
  const attachAdObserver = () => {
    const player = document.getElementById('movie_player');
    if (!player || player === observedPlayer) return;
    adObserver?.disconnect();
    observedPlayer = player;
    adObserver = new MutationObserver(syncAd);
    adObserver.observe(player, {
      attributes: true,
      attributeFilter: ['class'],
    });
    syncAd();
  };
  attachAdObserver();
  const playerObserver = new MutationObserver(attachAdObserver);
  playerObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  const abandon = () => {
    session += 1;
    stopClock?.();
    stopClock = null;
    cues = [];
    translations = new Map();
    overlay.unmount();
    platform.hideNativeSubtitles(false);
  };

  platform.watchNavigation(() => {
    abandon();
    boot();
  });

  const onSettingsChanged = (
    changes: { [key: string]: chrome.storage.StorageChange },
    area: string,
  ) => {
    if (!isExtensionContextAlive()) return;
    if (area === 'local' && changes.settings) boot();
  };
  onExtensionContextInvalidated(() => {
    try {
      chrome.storage.onChanged.removeListener(onSettingsChanged);
    } catch {
      // The chrome namespace is already unusable.
    }
  });
  try {
    if (isExtensionContextAlive()) {
      chrome.storage.onChanged.addListener(onSettingsChanged);
    }
  } catch (error) {
    if (isInvalidatedError(error)) markExtensionContextInvalidated();
  }

  postYouTubePresence('hello');
  const heartbeat = window.setInterval(() => {
    postYouTubePresence('heartbeat');
  }, 2000);
  window.addEventListener('pagehide', () => {
    window.clearInterval(heartbeat);
    closeYouTubeCaptionBridge();
  });
  boot();
}

function subtitleStyle(
  settings: {
    targetLang: string;
    fontSize: number;
    translationFontSize: number;
    maxWidth: number;
    backgroundOpacity: number;
    sentenceBreaks: boolean;
    captionOrder: 'source-first' | 'target-first';
  },
  sourceLang: string,
): SubtitleStyle {
  return {
    sourceLang,
    targetLang: settings.targetLang,
    sourceFontSize: settings.fontSize,
    targetFontSize: settings.translationFontSize,
    maxWidth: settings.maxWidth,
    backgroundOpacity: settings.backgroundOpacity,
    sentenceBreaks: settings.sentenceBreaks,
    sourceFirst: settings.captionOrder !== 'target-first',
  };
}

async function translateCues(
  cues: readonly Cue[],
  translations: Map<string, string>,
  sourceLang: string,
  targetLang: string,
  sentenceBreaks: boolean,
  timeMs: number,
  alive: () => boolean,
  paint: () => void,
): Promise<void> {
  const lines = cues.flatMap((cue) => {
    const parts = sentenceBreaks ? splitCueText(cue.text) : [cue.text];
    const usable = parts.length > 0 ? parts : [cue.text];
    return usable.map((text) => ({ cueId: cue.id, text }));
  });
  const startCue = Math.max(
    0,
    cues.findIndex((cue) => cue.startMs <= timeMs && timeMs < cue.endMs),
  );
  const startId = cues[startCue]?.id;
  const startLine = Math.max(
    0,
    lines.findIndex((line) => line.cueId === startId),
  );
  const ordered = [...lines.slice(startLine), ...lines.slice(0, startLine)];
  const buckets = new Map<string, string[]>();
  for (let index = 0; index < ordered.length; index += CHUNK_SIZE) {
    if (!alive()) return;
    const slice = ordered.slice(index, index + CHUNK_SIZE);
    try {
      const response = await requestTranslations({
        texts: slice.map((line) => line.text),
        sourceLang,
        targetLang,
        mode: 'sentence',
      });
      if (!alive()) return;
      slice.forEach((line, lineIndex) => {
        const error = response.errors[lineIndex];
        const text = response.translations[lineIndex];
        const bucket = buckets.get(line.cueId) ?? [];
        bucket.push(error || !text ? ja.translateFailed : text);
        buckets.set(line.cueId, bucket);
        translations.set(line.cueId, bucket.join('\n'));
      });
    } catch {
      if (!alive()) return;
      for (const line of slice) {
        const bucket = buckets.get(line.cueId) ?? [];
        bucket.push(ja.translateFailed);
        buckets.set(line.cueId, bucket);
        translations.set(line.cueId, bucket.join('\n'));
      }
    }
    paint();
  }
}

function debounce(fn: () => void, ms: number): () => void {
  let timer = 0;
  return () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(fn, ms);
  };
}

function waitFor<T>(
  read: () => T | null,
  timeoutMs: number,
): Promise<T | null> {
  const existing = read();
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: T | null) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timer);
      resolve(value);
    };
    const observer = new MutationObserver(() => {
      const value = read();
      if (value) finish(value);
    });
    const timer = window.setTimeout(() => finish(read()), timeoutMs);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  });
}
