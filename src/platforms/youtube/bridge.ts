import { isRecord } from '../../core/guard';
import { createId } from '../../core/id';
import type { Cue, TimedWord } from '../../core/types';
import { ja } from '../../i18n/ja';
import type { CaptionLoadResult } from '../types';
import { dualsubsWarn } from './log';
import { BRIDGE_SOURCE } from './protocol';

const TIMEOUT_MS = 16000;

export function requestYouTubeCaptions(
  videoId: string,
  sourceLang: string,
  targetLang: string,
): Promise<CaptionLoadResult> {
  const requestId = createId();
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      dualsubsWarn(
        'timed out waiting for the page script to return captions',
        videoId,
      );
      resolve({ ok: false, reason: 'not-ready', message: ja.captionsNotReady });
    }, TIMEOUT_MS);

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
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(sanitizeResult(data.result));
    };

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
    reason === 'audio-target'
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
