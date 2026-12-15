import { prepareAsrCaptions } from '../../core/captions/asr';
import { gateCaptionsOnAudio } from '../../core/captions/audio-language';
import { parseTranscript } from '../../core/captions/parse';
import {
  fallbackNotice,
  selectCaptionTrack,
  shownTrackIsTargetLanguage,
} from '../../core/captions/select-track';
import { isRecord } from '../../core/guard';
import type { CaptionTrack } from '../../core/types';
import { ja } from '../../i18n/ja';
import type { CaptionLoadResult } from '../types';
import { dualsubsDebug, dualsubsLog, dualsubsWarn } from './log';
import { parseCaptionTracks } from './player-response';
import {
  CONTENT_STALE_MS,
  ContentPresence,
  shouldReportCapture,
} from './presence';
import {
  BRIDGE_SOURCE,
  type BridgeRequest,
  type BridgeResponse,
} from './protocol';
import {
  inspectTimedTextUrl,
  isYouTubeTimedTextUrl,
  summarizeTimedText,
  TimedTextCache,
  type TimedTextHit,
  toPlayerTrackOption,
} from './timedtext';
import { getYouTubeVideoId } from './url';

const HOOK_KEY = '__dualsubsTimedText';
const PLAYER_WAIT_MS = 9000;
const DIRECT_FETCH_MS = 4000;
const contentPresence = new ContentPresence(CONTENT_STALE_MS);

interface YouTubePlayerElement extends HTMLElement {
  getPlayerResponse?: () => unknown;
  loadModule?: (name: string) => void;
  setOption?: (module: string, option: string, value: unknown) => void;
  getOption?: (module: string, option: string) => unknown;
}

interface HookState {
  cache: TimedTextCache;
}

installTimedTextHook();

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window) return;
  if (notePresence(event.data)) return;
  const request = asRequest(event.data);
  if (!request || !contentPresence.connected()) return;
  void handleRequest(request);
});

function notePresence(data: unknown): boolean {
  if (!isRecord(data) || data.source !== BRIDGE_SOURCE) return false;
  if (data.kind === 'bye') {
    contentPresence.close();
    return true;
  }
  if (data.kind === 'hello' || data.kind === 'heartbeat') {
    contentPresence.hear();
    return true;
  }
  return false;
}

async function handleRequest(request: BridgeRequest): Promise<void> {
  if (!contentPresence.connected()) return;
  try {
    const result = await loadFromPlayer(request);
    if (!contentPresence.connected()) return;
    respond(request.requestId, result);
  } catch (error) {
    if (!contentPresence.connected()) return;
    dualsubsWarn('caption load threw', error);
    const message = error instanceof Error ? error.message : ja.captionsFailed;
    respond(request.requestId, { ok: false, reason: 'fetch-failed', message });
  }
}

async function loadFromPlayer(
  request: BridgeRequest,
): Promise<CaptionLoadResult> {
  const currentId = getYouTubeVideoId(new URL(location.href));
  dualsubsLog(
    'caption request',
    request.videoId,
    `source=${request.sourceLang}`,
    `page=${currentId ?? '-'}`,
  );
  if (!currentId || currentId !== request.videoId) {
    return { ok: false, reason: 'not-ready', message: ja.captionsNotReady };
  }
  if (isAdPlaying()) {
    dualsubsLog('ad is playing; captions are not the video track yet');
    return { ok: false, reason: 'not-ready', message: ja.adPlaying };
  }

  const response = readPlayerResponse();
  if (!response)
    return { ok: false, reason: 'not-ready', message: ja.captionsNotReady };

  const tracks = parseCaptionTracks(response);
  dualsubsLog(
    'tracks',
    tracks
      .map(
        (track) => `${track.languageCode}${track.kind === 'asr' ? '/asr' : ''}`,
      )
      .join(', ') || '(none)',
  );
  const gate = gateCaptionsOnAudio(response, request.targetLang);
  dualsubsLog(
    'default audio',
    gate.detection.languageCode ?? 'unknown',
    gate.detection.source,
  );
  if (gate.action === 'skip') {
    if (gate.reason === 'target-language') {
      dualsubsLog('audio is in target language; skipped');
      return { ok: false, reason: 'audio-target', message: '' };
    }
    dualsubsLog('no English/Spanish captions; skipped');
    return { ok: false, reason: 'unsupported-language', message: '' };
  }

  if (tracks.length === 0)
    return { ok: false, reason: 'no-captions', message: ja.noCaptions };

  const choice = selectCaptionTrack(
    tracks,
    request.sourceLang,
    request.targetLang,
  );
  if (!choice) {
    dualsubsLog('no English/Spanish captions; skipped');
    return { ok: false, reason: 'unsupported-language', message: '' };
  }
  const track = choice.track;
  if (shownTrackIsTargetLanguage(track, request.targetLang)) {
    dualsubsLog('captions are in target language; hidden');
    return { ok: false, reason: 'target-language', message: '' };
  }
  if (choice.fallback) dualsubsLog(fallbackNotice(request.sourceLang, choice));
  const notice = null;

  const cache = hookState().cache;
  const cached = cache.find(request.videoId, track.languageCode, track.kind);
  if (cached && parseTranscript(cached.body).length > 0) {
    dualsubsLog('using caption body already captured from the player');
    return finishTrack(cached.body, track, notice);
  }

  const direct = await tryDirectFetch(track.baseUrl);
  if (direct) {
    dualsubsLog('direct baseUrl fetch returned captions');
    return finishTrack(direct, track, notice);
  }

  const player = getPlayer();
  if (!player?.setOption) {
    dualsubsWarn(
      'player has no setOption; cannot ask it to fetch a PO-token caption URL',
    );
    return { ok: false, reason: 'fetch-failed', message: ja.captionsEmpty };
  }

  const since = Date.now();
  const previous = readCurrentTrack(player);
  dualsubsLog('asking the player to load track', toPlayerTrackOption(track));
  armPlayer(player, track);
  const hit = await waitForCaptured(
    cache,
    request.videoId,
    track.languageCode,
    track.kind,
    since,
    PLAYER_WAIT_MS,
  );
  restoreTrack(player, previous);

  if (hit && parseTranscript(hit.body).length > 0) {
    dualsubsLog('player timedtext captured');
    return finishTrack(hit.body, track, notice);
  }
  if (hit) {
    dualsubsWarn('player timedtext did not parse', hit.body.slice(0, 120));
    return { ok: false, reason: 'fetch-failed', message: ja.captionsUnparsed };
  }
  dualsubsWarn(
    'timedtext capture timed out',
    request.videoId,
    track.languageCode,
  );
  return { ok: false, reason: 'fetch-failed', message: ja.captionsEmpty };
}

function finishTrack(
  body: string,
  track: CaptionTrack,
  notice: string | null,
): CaptionLoadResult {
  if (track.kind === 'asr') {
    const prepared = prepareAsrCaptions(body);
    if (prepared.cues.length > 0) {
      dualsubsLog(
        'asr segmented',
        `${prepared.cues.length} cues from ${prepared.words.length} words`,
      );
      return {
        ok: true,
        cues: prepared.cues,
        languageCode: track.languageCode,
        trackKind: 'asr',
        timedWords: prepared.words,
        ...(notice ? { notice } : {}),
      };
    }
  }
  const cues = parseTranscript(body);
  if (cues.length === 0) {
    return { ok: false, reason: 'fetch-failed', message: ja.captionsUnparsed };
  }
  return {
    ok: true,
    cues,
    languageCode: track.languageCode,
    trackKind: track.kind ?? null,
    ...(notice ? { notice } : {}),
  };
}

async function tryDirectFetch(baseUrl: string): Promise<string | null> {
  try {
    const response = await fetch(baseUrl, {
      credentials: 'include',
      signal: AbortSignal.timeout(DIRECT_FETCH_MS),
    });
    const body = await response.text();
    dualsubsLog(
      'direct timedtext',
      response.status,
      summarizeTimedText(baseUrl, body),
    );
    return parseTranscript(body).length > 0 ? body : null;
  } catch (error) {
    dualsubsWarn('direct timedtext failed', error);
    return null;
  }
}

function waitForCaptured(
  cache: TimedTextCache,
  videoId: string,
  languageCode: string,
  kind: string | undefined,
  since: number,
  timeoutMs: number,
): Promise<TimedTextHit | null> {
  const read = () => {
    const hit = cache.find(videoId, languageCode, kind);
    if (!hit || hit.capturedAt < since) return null;
    return hit;
  };
  const existing = read();
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const timer = window.setInterval(() => {
      const hit = read();
      if (hit) {
        window.clearInterval(timer);
        resolve(hit);
        return;
      }
      if (Date.now() - since >= timeoutMs) {
        window.clearInterval(timer);
        resolve(null);
      }
    }, 200);
  });
}

function getPlayer(): YouTubePlayerElement | null {
  const player = document.getElementById('movie_player');
  return player instanceof HTMLElement ? player : null;
}

function readPlayerResponse(): Record<string, unknown> | null {
  const player = getPlayer();
  if (player && typeof player.getPlayerResponse === 'function') {
    const value: unknown = player.getPlayerResponse();
    if (isRecord(value)) return value;
  }
  const win = window as Window & { ytInitialPlayerResponse?: unknown };
  return isRecord(win.ytInitialPlayerResponse)
    ? win.ytInitialPlayerResponse
    : null;
}

function readCurrentTrack(player: YouTubePlayerElement): unknown {
  try {
    return player.getOption?.('captions', 'track');
  } catch (error) {
    dualsubsWarn('getOption captions track failed', error);
    return undefined;
  }
}

function armPlayer(
  player: YouTubePlayerElement,
  track: ReturnType<typeof parseCaptionTracks>[number],
): void {
  try {
    player.loadModule?.('captions');
  } catch (error) {
    dualsubsWarn('loadModule captions failed', error);
  }
  const option = toPlayerTrackOption(track);
  try {
    player.setOption?.('captions', 'track', {});
    player.setOption?.('captions', 'track', option);
  } catch (error) {
    dualsubsWarn('setOption captions track failed', error);
  }
}

function restoreTrack(player: YouTubePlayerElement, previous: unknown): void {
  try {
    player.setOption?.('captions', 'track', previous ?? {});
    dualsubsLog('restored previous caption track');
  } catch (error) {
    dualsubsWarn('could not restore caption track', error);
  }
}

function isAdPlaying(): boolean {
  return (
    document.getElementById('movie_player')?.classList.contains('ad-showing') ??
    false
  );
}

function installTimedTextHook(): void {
  const state = hookState();
  const win = window as Window & {
    [HOOK_KEY]?: HookState & { installed?: boolean };
  };
  if (win[HOOK_KEY]?.installed) return;
  state.installed = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await originalFetch(input, init);
    const url = response.url || requestUrl(input);
    if (isYouTubeTimedTextUrl(url)) {
      void response
        .clone()
        .text()
        .then((body) => noteCapture(state.cache, url, body, 'fetch'))
        .catch((error: unknown) =>
          dualsubsWarn('could not read fetch timedtext', error),
        );
    }
    return response;
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function open(
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    (this as XMLHttpRequest & { __dualsubsUrl?: string }).__dualsubsUrl =
      String(url);
    return originalOpen.call(
      this,
      method,
      url,
      async ?? true,
      username,
      password,
    );
  };
  XMLHttpRequest.prototype.send = function send(
    body?: Document | XMLHttpRequestBodyInit | null,
  ) {
    this.addEventListener('load', () => {
      const tagged = this as XMLHttpRequest & { __dualsubsUrl?: string };
      const url = this.responseURL || tagged.__dualsubsUrl || '';
      if (!isYouTubeTimedTextUrl(url)) return;
      noteCapture(state.cache, url, xhrBody(this), 'xhr');
    });
    return originalSend.call(this, body);
  };

  dualsubsLog('timedtext hook installed');
}

function hookState(): HookState & { installed?: boolean } {
  const win = window as Window & {
    [HOOK_KEY]?: HookState & { installed?: boolean };
  };
  if (!win[HOOK_KEY]) win[HOOK_KEY] = { cache: new TimedTextCache() };
  return win[HOOK_KEY];
}

function noteCapture(
  cache: TimedTextCache,
  url: string,
  body: string,
  via: 'fetch' | 'xhr',
): void {
  if (body.trim()) cache.add(url, body);
  if (!contentPresence.connected()) return;
  const capturedId = inspectTimedTextUrl(url)?.videoId ?? null;
  const pageId = getYouTubeVideoId(new URL(location.href));
  if (!shouldReportCapture(pageId, capturedId)) return;
  dualsubsDebug(`captured ${via}`, summarizeTimedText(url, body));
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function xhrBody(xhr: XMLHttpRequest): string {
  try {
    if (typeof xhr.responseText === 'string' && xhr.responseText.length > 0)
      return xhr.responseText;
  } catch {
    // responseType is not text or the empty string.
  }
  return typeof xhr.response === 'string' ? xhr.response : '';
}

function respond(requestId: string, result: CaptionLoadResult): void {
  const message: BridgeResponse = {
    source: BRIDGE_SOURCE,
    kind: 'response',
    requestId,
    result,
  };
  if (result.ok) {
    dualsubsLog(
      'caption response',
      result.languageCode,
      `${result.cues.length} cues`,
      result.notice ?? '',
    );
  } else if (
    result.reason === 'no-captions' ||
    result.reason === 'no-track' ||
    result.reason === 'not-ready' ||
    result.reason === 'target-language' ||
    result.reason === 'audio-target' ||
    result.reason === 'unsupported-language'
  ) {
    dualsubsLog('caption response', result.reason, result.message);
  } else {
    dualsubsWarn('caption response', result.reason, result.message);
  }
  window.postMessage(message, '*');
}

function asRequest(data: unknown): BridgeRequest | null {
  if (!isRecord(data)) return null;
  if (data.source !== BRIDGE_SOURCE || data.kind !== 'request') return null;
  if (typeof data.requestId !== 'string' || typeof data.videoId !== 'string')
    return null;
  if (
    typeof data.sourceLang !== 'string' ||
    typeof data.targetLang !== 'string'
  )
    return null;
  return {
    source: BRIDGE_SOURCE,
    kind: 'request',
    requestId: data.requestId,
    videoId: data.videoId,
    sourceLang: data.sourceLang,
    targetLang: data.targetLang,
  };
}
