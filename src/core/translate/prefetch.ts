import { splitCueText } from '../captions/segment';
import type { Cue } from '../types';

/** How much wall-clock time of upcoming speech to translate first. */
export const PREFETCH_HORIZON_MS = 75_000;
export const PREFETCH_BATCH = 8;
export const PREFETCH_BACKGROUND_BATCH = 4;
export const PREFETCH_BACKGROUND_GAP_MS = 200;

export interface PrefetchLine {
  cueId: string;
  text: string;
  startMs: number;
  endMs: number;
}

export function cueLines(
  cues: readonly Cue[],
  sentenceBreaks: boolean,
): PrefetchLine[] {
  const lines: PrefetchLine[] = [];
  for (const cue of cues) {
    const parts = sentenceBreaks ? splitCueText(cue.text) : [cue.text];
    const usable = parts.length > 0 ? parts : [cue.text];
    for (const text of usable) {
      if (!text.trim()) continue;
      lines.push({
        cueId: cue.id,
        text,
        startMs: cue.startMs,
        endMs: cue.endMs,
      });
    }
  }
  return lines;
}

/** At 2x, look twice as far into the video so the same wall-clock lead remains. */
export function prefetchHorizonMs(playbackRate: number): number {
  const rate =
    Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
  return Math.round(PREFETCH_HORIZON_MS * rate);
}

export function orderPrefetch(
  lines: readonly PrefetchLine[],
  timeMs: number,
  playbackRate: number,
): { ahead: PrefetchLine[]; later: PrefetchLine[] } {
  const horizonEnd = timeMs + prefetchHorizonMs(playbackRate);
  const ahead: PrefetchLine[] = [];
  const upcoming: PrefetchLine[] = [];
  const future: PrefetchLine[] = [];
  const past: PrefetchLine[] = [];
  for (const line of lines) {
    const current = line.startMs <= timeMs && timeMs < line.endMs;
    if (current) ahead.push(line);
    else if (line.startMs > timeMs && line.startMs <= horizonEnd)
      upcoming.push(line);
    else if (line.startMs > horizonEnd) future.push(line);
    else past.push(line);
  }
  return { ahead: [...ahead, ...upcoming], later: [...future, ...past] };
}

export interface PrefetchSimResult {
  /** Cues whose translation arrived after they had already started. */
  lateCueStarts: number[];
  onTime: number;
  batches: number;
  elapsedMs: number;
}

/**
 * Virtual playback. Each batch is one request that takes `latencyMs`.
 * Video time advances by latency × playback rate while that request is in flight.
 */
export async function simulatePrefetch(options: {
  cues: readonly Cue[];
  playbackRate: number;
  latencyMs: number;
  sentenceBreaks?: boolean;
  batchSize?: number;
}): Promise<PrefetchSimResult> {
  const rate =
    Number.isFinite(options.playbackRate) && options.playbackRate > 0
      ? options.playbackRate
      : 1;
  const batchSize = options.batchSize ?? PREFETCH_BATCH;
  const sentenceBreaks = options.sentenceBreaks ?? true;
  const lines = cueLines(options.cues, sentenceBreaks);
  const ready = new Set<string>();
  const lateCueStarts: number[] = [];
  const seenLate = new Set<number>();
  let videoMs = 0;
  let elapsedMs = 0;
  let batches = 0;

  const cueTexts = new Map<string, string[]>();
  for (const line of lines) {
    const list = cueTexts.get(line.cueId) ?? [];
    list.push(line.text);
    cueTexts.set(line.cueId, list);
  }

  while (ready.size < lines.length) {
    const pending = lines.filter((line) => !ready.has(lineKey(line)));
    const { ahead, later } = orderPrefetch(pending, videoMs, rate);
    const pool = ahead.length > 0 ? ahead : later;
    const batch = pool.slice(0, batchSize);
    if (batch.length === 0) break;
    const delay = options.latencyMs;
    const arrival = videoMs + delay * rate;
    elapsedMs += delay;
    batches += 1;
    for (const cue of options.cues) {
      if (cue.startMs >= arrival || seenLate.has(cue.startMs)) continue;
      const needed = cueTexts.get(cue.id) ?? [];
      const complete = needed.every((text) =>
        ready.has(lineKeyFor(cue.id, text)),
      );
      if (!complete) {
        seenLate.add(cue.startMs);
        lateCueStarts.push(cue.startMs);
      }
    }
    for (const line of batch) ready.add(lineKey(line));
    videoMs = arrival;
  }

  return {
    lateCueStarts,
    onTime: options.cues.length - lateCueStarts.length,
    batches,
    elapsedMs,
  };
}

function lineKey(line: PrefetchLine): string {
  return lineKeyFor(line.cueId, line.text);
}

function lineKeyFor(cueId: string, text: string): string {
  return `${cueId}\u0000${text}`;
}
