import type { Cue } from '../types';

/**
 * Find the cue visible at `timeMs`.
 * Start is inclusive and end is exclusive.
 * Cues must be sorted by startMs. When cues overlap, the later start wins.
 */
export function findActiveCue(
  cues: readonly Cue[],
  timeMs: number,
): Cue | null {
  if (cues.length === 0 || !Number.isFinite(timeMs)) return null;

  let lo = 0;
  let hi = cues.length - 1;
  let candidate = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (!cue) break;
    if (cue.startMs <= timeMs) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (candidate < 0) return null;

  for (let index = candidate; index >= 0; index -= 1) {
    const cue = cues[index];
    if (cue && timeMs < cue.endMs) return cue;
  }

  return null;
}
