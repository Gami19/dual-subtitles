import { describe, expect, it, vi } from 'vitest';
import { translateBatch } from '../src/core/translate/batch';
import {
  MemoryTranslationCache,
  translationCacheKey,
} from '../src/core/translate/cache';
import type { TranslationRequest } from '../src/core/types';

const request = (
  text: string,
  mode: TranslationRequest['mode'] = 'sentence',
): TranslationRequest => ({
  text,
  sourceLang: 'en',
  targetLang: 'ja',
  mode,
  context: mode === 'word' ? 'a sentence' : undefined,
});

describe('MemoryTranslationCache', () => {
  it('evicts the oldest entries past the limit', () => {
    let clock = 0;
    const cache = new MemoryTranslationCache(undefined, 2, () => {
      clock += 1;
      return clock;
    });
    cache.set('a', '1');
    cache.set('b', '2');
    cache.set('c', '3');
    expect(cache.size()).toBe(2);
    expect(cache.get('a')).toBeNull();
    expect(cache.get('c')).toBe('3');
  });

  it('builds stable keys that include word context', () => {
    const sentence = request('bank');
    const word = request('bank', 'word');
    expect(translationCacheKey('google', sentence)).not.toBe(
      translationCacheKey('google', word),
    );
    expect(translationCacheKey('google', word)).toBe(
      translationCacheKey('google', { ...word }),
    );
  });
});

describe('translateBatch', () => {
  it('skips cached lines and does not cache failures', async () => {
    const cache = new MemoryTranslationCache();
    const translate = vi.fn(async (item: TranslationRequest) => {
      if (item.text === 'bad') throw new Error('boom');
      return `訳:${item.text}`;
    });

    const first = await translateBatch(
      [request('hello'), request(''), request('bad')],
      {
        engineId: 'google',
        cache,
        translate,
        concurrency: 2,
      },
    );
    expect(first).toEqual([
      { text: '訳:hello', error: null },
      { text: '', error: null },
      { text: '', error: 'boom' },
    ]);
    expect(translate).toHaveBeenCalledTimes(2);

    translate.mockClear();
    const second = await translateBatch([request('hello'), request('bad')], {
      engineId: 'google',
      cache,
      translate,
      concurrency: 2,
    });
    expect(second[0]).toEqual({ text: '訳:hello', error: null });
    expect(second[1]?.error).toBe('boom');
    expect(translate).toHaveBeenCalledTimes(1);
    expect(translate).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'bad' }),
    );
  });
});
