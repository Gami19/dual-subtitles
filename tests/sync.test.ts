import { describe, expect, it } from 'vitest';
import { parseJson3 } from '../src/core/captions/parse';
import { findActiveCue } from '../src/core/captions/sync';
import type { Cue } from '../src/core/types';

const cues: Cue[] = [
  { id: 'a', startMs: 0, endMs: 1000, text: 'A' },
  { id: 'b', startMs: 1000, endMs: 2000, text: 'B' },
  { id: 'c', startMs: 2500, endMs: 3000, text: 'C' },
];

describe('findActiveCue', () => {
  it('includes the start and excludes the end', () => {
    expect(findActiveCue(cues, 0)?.id).toBe('a');
    expect(findActiveCue(cues, 999)?.id).toBe('a');
    expect(findActiveCue(cues, 1000)?.id).toBe('b');
    expect(findActiveCue(cues, 2000)).toBeNull();
  });

  it('returns null in gaps, before the first cue, and after the last', () => {
    expect(findActiveCue(cues, -1)).toBeNull();
    expect(findActiveCue(cues, 2200)).toBeNull();
    expect(findActiveCue(cues, 3000)).toBeNull();
    expect(findActiveCue([], 0)).toBeNull();
  });

  it('prefers the later cue when ranges overlap', () => {
    const overlapping: Cue[] = [
      { id: 'long', startMs: 0, endMs: 5000, text: 'long' },
      { id: 'short', startMs: 1000, endMs: 2000, text: 'short' },
    ];
    expect(findActiveCue(overlapping, 1500)?.id).toBe('short');
    expect(findActiveCue(overlapping, 3000)?.id).toBe('long');
    expect(findActiveCue(overlapping, 5000)).toBeNull();
  });

  it('follows a parsed transcript across a timeline', () => {
    const parsed = parseJson3({
      events: [
        { tStartMs: 1040, dDurationMs: 3280, segs: [{ utf8: 'Hello world' }] },
        { tStartMs: 4320, dDurationMs: 2000, segs: [{ utf8: 'Next line' }] },
      ],
    });
    const timeline = [0, 1040, 2000, 4319, 4320, 6319, 6320];
    expect(
      timeline.map((time) => findActiveCue(parsed, time)?.text ?? null),
    ).toEqual([
      null,
      'Hello world',
      'Hello world',
      'Hello world',
      'Next line',
      'Next line',
      null,
    ]);
  });
});
