import { parseTranscript } from '../../core/captions/parse';
import { selectCaptionTrack } from '../../core/captions/select-track';
import { isRecord } from '../../core/guard';
import { ja } from '../../i18n/ja';
import type { CaptionLoadResult } from '../types';
import { parseCaptionTracks } from './player-response';
import {
  BRIDGE_SOURCE,
  type BridgeRequest,
  type BridgeResponse,
} from './protocol';
import { getYouTubeVideoId } from './url';

interface YouTubePlayerElement extends HTMLElement {
  getPlayerResponse?: () => unknown;
}

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window) return;
  const request = asRequest(event.data);
  if (!request) return;
  void handleRequest(request);
});

async function handleRequest(request: BridgeRequest): Promise<void> {
  try {
    respond(request.requestId, await loadFromPlayer(request));
  } catch (error) {
    const message = error instanceof Error ? error.message : ja.captionsFailed;
    respond(request.requestId, { ok: false, reason: 'fetch-failed', message });
  }
}

async function loadFromPlayer(
  request: BridgeRequest,
): Promise<CaptionLoadResult> {
  const currentId = getYouTubeVideoId(new URL(location.href));
  if (!currentId || currentId !== request.videoId) {
    return { ok: false, reason: 'not-ready', message: ja.captionsNotReady };
  }

  const response = readPlayerResponse();
  if (!response)
    return { ok: false, reason: 'not-ready', message: ja.captionsNotReady };

  const tracks = parseCaptionTracks(response);
  if (tracks.length === 0)
    return { ok: false, reason: 'no-captions', message: ja.noCaptions };

  const track = selectCaptionTrack(
    tracks,
    request.sourceLang,
    request.targetLang,
  );
  if (!track) return { ok: false, reason: 'no-track', message: ja.noTrack };

  const cues = await fetchCues(track.baseUrl);
  if (cues.length === 0)
    return { ok: false, reason: 'fetch-failed', message: ja.captionsFailed };
  return {
    ok: true,
    cues,
    languageCode: track.languageCode,
    trackKind: track.kind ?? null,
  };
}

function readPlayerResponse(): Record<string, unknown> | null {
  const player = document.getElementById('movie_player');
  if (player && 'getPlayerResponse' in player) {
    const fn = (player as YouTubePlayerElement).getPlayerResponse;
    if (typeof fn === 'function') {
      const value: unknown = fn.call(player);
      if (isRecord(value)) return value;
    }
  }
  const win = window as Window & { ytInitialPlayerResponse?: unknown };
  return isRecord(win.ytInitialPlayerResponse)
    ? win.ytInitialPlayerResponse
    : null;
}

async function fetchCues(baseUrl: string) {
  const first = await fetch(baseUrl, { credentials: 'include' });
  if (first.ok) {
    const cues = parseTranscript(await first.text());
    if (cues.length > 0) return cues;
  }

  const url = new URL(baseUrl, location.origin);
  url.searchParams.set('fmt', 'json3');
  const second = await fetch(url.toString(), { credentials: 'include' });
  if (!second.ok) throw new Error(`${ja.captionsFailed} (${second.status})`);
  return parseTranscript(await second.text());
}

function respond(requestId: string, result: CaptionLoadResult): void {
  const message: BridgeResponse = {
    source: BRIDGE_SOURCE,
    kind: 'response',
    requestId,
    result,
  };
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
