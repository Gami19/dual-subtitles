import { describe, expect, it } from 'vitest';
import {
  alignList,
  packDelimited,
  unpackDelimited,
  unpackJsonList,
} from '../src/core/translate/align';
import {
  orderPrefetch,
  prefetchHorizonMs,
  simulatePrefetch,
} from '../src/core/translate/prefetch';
import type { Cue } from '../src/core/types';

function cues(count: number, gapMs: number): Cue[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `c${index}`,
    startMs: index * gapMs,
    endMs: index * gapMs + gapMs,
    text: `Sentence ${index} is ready now.`,
  }));
}

describe('orderPrefetch', () => {
  const lines = cues(6, 20_000).map((cue) => ({
    cueId: cue.id,
    text: cue.text,
    startMs: cue.startMs,
    endMs: cue.endMs,
  }));

  it('puts the current cue and the next horizon ahead of the rest', () => {
    const plan = orderPrefetch(lines, 20_000, 1);
    expect(plan.ahead.map((line) => line.cueId)).toEqual([
      'c1',
      'c2',
      'c3',
      'c4',
    ]);
    expect(plan.later.map((line) => line.cueId)).toEqual(['c5', 'c0']);
  });

  it('moves the window when playback seeks', () => {
    const plan = orderPrefetch(lines, 100_000, 1);
    expect(plan.ahead[0]?.cueId).toBe('c5');
  });

  it('looks farther ahead at 2x', () => {
    expect(prefetchHorizonMs(1)).toBe(75_000);
    expect(prefetchHorizonMs(2)).toBe(150_000);
    const plan = orderPrefetch(lines, 0, 2);
    expect(plan.ahead.map((line) => line.cueId)).toEqual([
      'c0',
      'c1',
      'c2',
      'c3',
      'c4',
      'c5',
    ]);
  });
});

describe('batch alignment', () => {
  it('keeps sentence order when the delimiter survives', () => {
    expect(packDelimited(['One.', 'Two.'])).toContain('<|s|>');
    expect(unpackDelimited('いち。\n<|s|>\nに。', 2)).toEqual([
      'いち。',
      'に。',
    ]);
    expect(unpackDelimited('いち。に。', 2)).toBeNull();
    expect(alignList(2, ['a', ''])).toBeNull();
  });

  it('reads a JSON list and rejects a short one', () => {
    expect(unpackJsonList('["サーバー。","方法は？"]', 2)).toEqual([
      'サーバー。',
      '方法は？',
    ]);
    expect(unpackJsonList('["だけ"]', 2)).toBeNull();
    expect(unpackJsonList('not json', 1)).toBeNull();
  });
});

describe('simulatePrefetch', () => {
  it('keeps translations ready at 1x except the opening cue', async () => {
    const result = await simulatePrefetch({
      cues: cues(24, 4_000),
      playbackRate: 1,
      latencyMs: 500,
    });
    expect(result.lateCueStarts).toEqual([0]);
    expect(result.onTime).toBe(23);
    expect(result.batches).toBe(4);
    expect(result.elapsedMs).toBe(2_000);
  });

  it('keeps translations ready at 2x with a slower request', async () => {
    const result = await simulatePrefetch({
      cues: cues(24, 4_000),
      playbackRate: 2,
      latencyMs: 800,
    });
    expect(result.lateCueStarts).toEqual([0]);
    expect(result.onTime).toBe(23);
    expect(result.elapsedMs).toBe(2_400);
  });
});
