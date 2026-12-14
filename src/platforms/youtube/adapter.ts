import { sleep } from '../../core/async';
import { ja } from '../../i18n/ja';
import type { Platform } from '../types';
import { requestYouTubeCaptions } from './bridge';
import { dualsubsLog } from './log';
import { getYouTubeVideoId, isYouTubeHost } from './url';

const PAGE_STYLE_ID = 'dualsubs-page-style';
const HIDE_CLASS = 'dualsubs-hide-native';

const PAGE_CSS = `
#movie_player.${HIDE_CLASS} .ytp-caption-window-container,
#movie_player.${HIDE_CLASS} .ytp-caption-window-bottom,
#movie_player.${HIDE_CLASS} .caption-window {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

export const youtubePlatform: Platform = {
  id: 'youtube',
  matches(url) {
    return isYouTubeHost(url);
  },
  getVideoId(url) {
    return getYouTubeVideoId(url);
  },
  watchNavigation(onChange) {
    let last = location.href;
    const notify = () => {
      if (location.href === last) return;
      last = location.href;
      onChange();
    };
    document.addEventListener('yt-navigate-start', onChange);
    document.addEventListener('yt-navigate-finish', notify);
    window.addEventListener('popstate', notify);
    const timer = window.setInterval(notify, 800);
    return () => {
      document.removeEventListener('yt-navigate-start', onChange);
      document.removeEventListener('yt-navigate-finish', notify);
      window.removeEventListener('popstate', notify);
      window.clearInterval(timer);
    };
  },
  ensurePageStyle() {
    if (document.getElementById(PAGE_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = PAGE_STYLE_ID;
    style.textContent = PAGE_CSS;
    document.documentElement.append(style);
  },
  hideNativeSubtitles(hide) {
    document.getElementById('movie_player')?.classList.toggle(HIDE_CLASS, hide);
  },
  isAdPlaying() {
    return (
      document
        .getElementById('movie_player')
        ?.classList.contains('ad-showing') ?? false
    );
  },
  getVideoElement() {
    const player = document.getElementById('movie_player');
    const video =
      player?.querySelector('video') ??
      document.querySelector('#movie_player video');
    return video instanceof HTMLVideoElement ? video : null;
  },
  getContainer() {
    return document.getElementById('movie_player');
  },
  loadCaptions(videoId, sourceLang, targetLang) {
    return loadWithRetry(videoId, sourceLang, targetLang);
  },
};

const NOT_READY_DEADLINE_MS = 25000;

async function loadWithRetry(
  videoId: string,
  sourceLang: string,
  targetLang: string,
) {
  const deadline = Date.now() + NOT_READY_DEADLINE_MS;
  let last = await requestYouTubeCaptions(videoId, sourceLang, targetLang);
  dualsubsLog('load attempt', describe(last));
  while (!last.ok && last.reason === 'not-ready' && Date.now() < deadline) {
    await sleep(500);
    if (getYouTubeVideoId(new URL(location.href)) !== videoId) {
      return {
        ok: false as const,
        reason: 'not-ready' as const,
        message: ja.captionsNotReady,
      };
    }
    last = await requestYouTubeCaptions(videoId, sourceLang, targetLang);
    dualsubsLog('load attempt', describe(last));
  }
  if (!last.ok && last.reason === 'fetch-failed') {
    await sleep(700);
    if (getYouTubeVideoId(new URL(location.href)) === videoId) {
      const retry = await requestYouTubeCaptions(
        videoId,
        sourceLang,
        targetLang,
      );
      dualsubsLog('load retry', describe(retry));
      if (retry.ok) return retry;
      return retry;
    }
  }
  return last;
}

function describe(
  result: Awaited<ReturnType<typeof requestYouTubeCaptions>>,
): string {
  if (result.ok) return `ok ${result.languageCode} ${result.cues.length} cues`;
  return `${result.reason}: ${result.message}`;
}
