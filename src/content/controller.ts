import { sleep } from '../core/async';
import { splitCueText } from '../core/captions/segment';
import { findActiveCue } from '../core/captions/sync';
import {
  isExtensionContextAlive,
  isInvalidatedError,
  markExtensionContextInvalidated,
  onExtensionContextInvalidated,
} from '../core/extension-context';
import { toPublicSettings } from '../core/settings';
import {
  cueLines,
  orderPrefetch,
  PREFETCH_BACKGROUND_BATCH,
  PREFETCH_BACKGROUND_GAP_MS,
  PREFETCH_BATCH,
} from '../core/translate/prefetch';
import type { Cue } from '../core/types';
import { createSavedWord } from '../core/words';
import { ja } from '../i18n/ja';
import type { Platform } from '../platforms/types';
import {
  closeYouTubeCaptionBridge,
  postYouTubePresence,
} from '../platforms/youtube/bridge';
import { dualsubsDebug, dualsubsLog } from '../platforms/youtube/log';
import { canonicalWatchUrl } from '../platforms/youtube/url';
import { loadSettings } from '../storage/settings-store';
import { addWord } from '../storage/words-store';
import { SubtitleOverlay, type SubtitleStyle } from './overlay';
import { bindPlayback } from './playback';
import { punctuateAsrWords } from './punctuate-client';
import { requestTranslations } from './translate-client';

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
        if (token !== session || cues.length === 0) {
          overlay.unmount();
          platform.hideNativeSubtitles(false);
          return;
        }
        trackLang = result.languageCode;
        sentenceBreaks = settings.sentenceBreaks;
        const memory = new Map<string, string>();
        const publish = () => {
          for (const cue of cues) {
            const text = rememberedCue(cue, sentenceBreaks, memory);
            if (text) translations.set(cue.id, text);
            else translations.delete(cue.id);
          }
          paint();
        };
        overlay.mount(container, subtitleStyle(settings, trackLang));
        overlay.setNotice(result.notice ?? null);
        overlay.setStatus(null);
        platform.hideNativeSubtitles(true);
        lastTimeMs = nextVideo.currentTime * 1000;
        publish();
        void prefetchTranslations({
          getCues: () => cues,
          getTimeMs: () => (video ? video.currentTime * 1000 : lastTimeMs),
          getRate: () => video?.playbackRate || 1,
          sentenceBreaks: () => sentenceBreaks,
          memory,
          sourceLang: trackLang,
          targetLang: settings.targetLang,
          alive: () => token === session,
          onUpdate: publish,
        });
        if (
          result.trackKind === 'asr' &&
          settings.punctuateAsr &&
          result.timedWords &&
          result.timedWords.length > 0
        ) {
          void punctuateAsrWords(result.timedWords).then((refined) => {
            if (token !== session) return;
            if (refined) {
              cues = refined;
              dualsubsLog('asr punctuation applied', `${cues.length} cues`);
              publish();
            } else {
              dualsubsLog('asr punctuation fell back to pause segmentation');
            }
          });
        }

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

function rememberedCue(
  cue: Cue,
  sentenceBreaks: boolean,
  memory: ReadonlyMap<string, string>,
): string | null {
  const parts = sentenceBreaks ? splitCueText(cue.text) : [cue.text];
  const usable = parts.length > 0 ? parts : [cue.text];
  if (usable.some((part) => !memory.has(part))) return null;
  return usable.map((part) => memory.get(part) ?? '').join('\n');
}

async function prefetchTranslations(input: {
  getCues: () => readonly Cue[];
  getTimeMs: () => number;
  getRate: () => number;
  sentenceBreaks: () => boolean;
  memory: Map<string, string>;
  sourceLang: string;
  targetLang: string;
  alive: () => boolean;
  onUpdate: () => void;
}): Promise<void> {
  const failed = new Set<string>();
  while (input.alive()) {
    const breaks = input.sentenceBreaks();
    const lines = cueLines(input.getCues(), breaks).filter(
      (line) => !input.memory.has(line.text) && !failed.has(line.text),
    );
    if (lines.length === 0) return;
    const timeMs = input.getTimeMs();
    const rate = input.getRate();
    const { ahead, later } = orderPrefetch(lines, timeMs, rate);
    const urgent = ahead.length > 0;
    const batch = (urgent ? ahead : later).slice(
      0,
      urgent ? PREFETCH_BATCH : PREFETCH_BACKGROUND_BATCH,
    );
    if (batch.length === 0) return;
    try {
      const response = await requestTranslations({
        texts: batch.map((line) => line.text),
        sourceLang: input.sourceLang,
        targetLang: input.targetLang,
        mode: 'sentence',
      });
      if (!input.alive()) return;
      batch.forEach((line, index) => {
        const error = response.errors[index];
        const text = response.translations[index];
        if (!error && text) input.memory.set(line.text, text);
        else failed.add(line.text);
      });
    } catch {
      if (!input.alive()) return;
      for (const line of batch) failed.add(line.text);
    }
    input.onUpdate();
    const all = cueLines(input.getCues(), breaks);
    const done = all.filter((line) => input.memory.has(line.text)).length;
    dualsubsDebug(
      'prefetch',
      `${done}/${all.length}`,
      `ahead ${ahead.length}`,
      `batch ${batch.length}`,
      `t=${Math.round(timeMs)}`,
      `rate=${rate}`,
    );
    if (!urgent) await sleep(PREFETCH_BACKGROUND_GAP_MS);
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
