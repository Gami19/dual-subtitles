import { runPool } from '../async';
import type { TranslationRequest } from '../types';
import { type MemoryTranslationCache, translationCacheKey } from './cache';

export interface BatchResult {
  text: string;
  error: string | null;
}

export async function translateBatch(
  requests: readonly TranslationRequest[],
  deps: {
    engineId: string;
    cache: MemoryTranslationCache;
    translate: (request: TranslationRequest) => Promise<string>;
    concurrency: number;
  },
): Promise<BatchResult[]> {
  const results: BatchResult[] = requests.map(() => ({
    text: '',
    error: null,
  }));
  const pending: number[] = [];

  requests.forEach((request, index) => {
    if (!request.text.trim()) return;
    const key = translationCacheKey(deps.engineId, request);
    const hit = deps.cache.get(key);
    if (hit != null) {
      results[index] = { text: hit, error: null };
      return;
    }
    pending.push(index);
  });

  await runPool(pending, deps.concurrency, async (index) => {
    const request = requests[index];
    if (!request) return;
    try {
      const text = (await deps.translate(request)).trim();
      if (!text) {
        results[index] = { text: '', error: '翻訳結果が空です' };
        return;
      }
      deps.cache.set(translationCacheKey(deps.engineId, request), text);
      results[index] = { text, error: null };
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : '翻訳に失敗しました';
      results[index] = { text: '', error: message };
    }
  });

  return results;
}
