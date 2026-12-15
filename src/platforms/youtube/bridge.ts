import { isRecord } from '../../core/guard';
import { createId } from '../../core/id';
import type { Cue, TimedWord } from '../../core/types';
import { ja } from '../../i18n/ja';
import type { CaptionLoadResult } from '../types';
import { dualsubsWarn } from './log';
import { BRIDGE_SOURCE, type BridgePresenceMessage } from './protocol';

const TIMEOUT_MS = 16000;
const pendingCancels = new Set<() => void>();
let bridgeClosed = false;

export function postYouTubePresence(kind: BridgePresenceMessage['kind']): void {
  if (kind === 'bye') bridgeClosed = true;
  if (bridgeClosed && kind !== 'bye') return;
  window.postMessage({ source: BRIDGE_SOURCE, kind }, '*');
}

/** Drop in-flight caption waits and tell the page script to stop replying. */
export function closeYouTubeCaptionBridge(): void {
  bridgeClosed = true;
  postYouTubePresence('bye');
  for (const cancel of [...pendingCancels]) cancel();
  pendingCancels.clear();
}

export function requestYouTubeCaptions(
  videoId: string,
  sourceLang: string,
  targetLang: string,
): Promise<CaptionLoadResult> {
  const requestId = createId();
  if (bridgeClosed) {
    return Promise.resolve({
      ok: false,
      reason: 'not-ready',
      message: ja.captionsNotReady,
    });
  }
  return new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    const finish = (result: CaptionLoadResult, warnTimeout: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      pendingCancels.delete(cancel);
      if (warnTimeout) {
        dualsubsWarn(
          'timed out waiting for the page script to return captions',
          videoId,
        );
      }
      resolve(result);
    };
    const cancel = () => {
      finish(
        { ok: false, reason: 'not-ready', message: ja.captionsNotReady },
        false,
      );
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data;
      if (!isRecord(data)) return;
      if (
        data.source !== BRIDGE_SOURCE ||
        data.kind !== 'response' ||
        data.requestId !== requestId
      )
        return;
      finish(sanitizeResult(data.result), false);
    };

    timer = window.setTimeout(() => {
      finish(
        { ok: false, reason: 'not-ready', message: ja.captionsNotReady },
        true,
      );
    }, TIMEOUT_MS);
    pendingCancels.add(cancel);
    window.addEventListener('message', onMessage);
    window.postMessage(
      {
        source: BRIDGE_SOURCE,
        kind: 'request',
        requestId,
        videoId,
        sourceLang,
        targetLang,
      },
      '*',
    );
  });
}

function sanitizeResult(value: unknown): CaptionLoadResult {
  if (!isRecord(value))
    return { ok: false, reason: 'fetch-failed', message: ja.captionsFailed };
  if (value.ok === true) {
    const cues = sanitizeCues(value.cues);
    if (cues.length === 0 || typeof value.languageCode !== 'string') {
      return { ok: false, reason: 'fetch-failed', message: ja.captionsFailed };
    }
    const timedWords = sanitizeTimedWords(value.timedWords);
    return {
      ok: true,
      cues,
      languageCode: value.languageCode,
      trackKind: typeof value.trackKind === 'string' ? value.trackKind : null,
      ...(timedWords.length > 0 ? { timedWords } : {}),
      ...(typeof value.notice === 'string' && value.notice.trim()
        ? { notice: value.notice.slice(0, 240) }
        : {}),
    };
  }
  const reason = value.reason;
  if (
    reason === 'not-ready' ||
    reason === 'no-captions' ||
    reason === 'no-track' ||
    reason === 'fetch-failed' ||
    reason === 'target-language' ||
    reason === 'audio-target' ||
    reason === 'unsupported-language'
  ) {
    const message =
      typeof value.message === 'string' ? value.message : ja.captionsFailed;
    return { ok: false, reason, message };
  }
  return { ok: false, reason: 'fetch-failed', message: ja.captionsFailed };
}

function sanitizeTimedWords(value: unknown): TimedWord[] {
  if (!Array.isArray(value)) return [];
  const words: TimedWord[] = [];
  for (const item of value.slice(0, 8000)) {
    if (!isRecord(item)) continue;
    if (typeof item.text !== 'string' || !item.text.trim()) continue;
    if (typeof item.startMs !== 'number' || typeof item.endMs !== 'number')
      continue;
    if (!Number.isFinite(item.startMs) || !Number.isFinite(item.endMs))
      continue;
    words.push({
      text: item.text,
      startMs: item.startMs,
      endMs: Math.max(item.startMs, item.endMs),
    });
  }
  return words;
}

function sanitizeCues(value: unknown): Cue[] {
  if (!Array.isArray(value)) return [];
  const cues: Cue[] = [];
  for (const item of value.slice(0, 5000)) {
    if (!isRecord(item)) continue;
    if (
      typeof item.text !== 'string' ||
      typeof item.startMs !== 'number' ||
      typeof item.endMs !== 'number'
    )
      continue;
    if (
      !Number.isFinite(item.startMs) ||
      !Number.isFinite(item.endMs) ||
      item.endMs <= item.startMs
    )
      continue;
    cues.push({
      id: typeof item.id === 'string' ? item.id : `c${cues.length}`,
      startMs: item.startMs,
      endMs: item.endMs,
      text: item.text,
    });
  }
  return cues;
}
