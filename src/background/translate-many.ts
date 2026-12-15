import { runPool, sleep } from '../core/async';
import { SENTENCE_BATCH } from '../core/translate/align';
import type { MemoryTranslationCache } from '../core/translate/cache';
import { translationCacheKey } from '../core/translate/cache';
import type { Settings, TranslationRequest } from '../core/types';
import { translateDeepLSentences, translateWithDeepL } from './providers/deepl';
import {
  translateGoogleSentences,
  translateWithGoogle,
} from './providers/google';
import {
  translateOpenAISentences,
  translateWithOpenAI,
} from './providers/openai';

const PACK_CONCURRENCY = 2;

export async function translateAll(
  requests: readonly TranslationRequest[],
  settings: Settings,
  cache: MemoryTranslationCache,
  engineId: string,
): Promise<Array<{ text: string; error: string | null }>> {
  const results: Array<{ text: string; error: string | null }> = requests.map(
    () => ({ text: '', error: null }),
  );
  const pending: number[] = [];
  requests.forEach((request, index) => {
    if (!request.text.trim()) return;
    const hit = cache.get(translationCacheKey(engineId, request));
    if (hit != null) {
      results[index] = { text: hit, error: null };
      return;
    }
    pending.push(index);
  });

  const groups = groupSentences(requests, pending);
  await runPool(groups, PACK_CONCURRENCY, async (group) => {
    await withBackoff(async () => {
      const translated = await translateGroup(
        settings,
        group
          .map((index) => requests[index])
          .filter((item): item is TranslationRequest => Boolean(item)),
      );
      group.forEach((index, offset) => {
        const request = requests[index];
        const text = translated[offset]?.trim() ?? '';
        if (!request || !text) {
          results[index] = { text: '', error: '翻訳結果が空です' };
          return;
        }
        cache.set(translationCacheKey(engineId, request), text);
        results[index] = { text, error: null };
      });
    }).catch((error: unknown) => {
      const message =
        error instanceof Error && error.message
          ? error.message
          : '翻訳に失敗しました';
      for (const index of group) results[index] = { text: '', error: message };
    });
  });
  return results;
}

function groupSentences(
  requests: readonly TranslationRequest[],
  pending: readonly number[],
): number[][] {
  const groups: number[][] = [];
  let current: number[] = [];
  for (const index of pending) {
    const request = requests[index];
    const packable = request?.mode === 'sentence';
    if (!packable) {
      if (current.length > 0) groups.push(current);
      current = [];
      groups.push([index]);
      continue;
    }
    current.push(index);
    if (current.length >= SENTENCE_BATCH) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

async function translateGroup(
  settings: Settings,
  requests: readonly TranslationRequest[],
): Promise<string[]> {
  const first = requests[0];
  if (!first) return [];
  if (requests.length === 1 || first.mode === 'word') {
    return [await translateOne(settings, first)];
  }
  const texts = requests.map((request) => request.text);
  const packed = await translatePacked(settings, first, texts);
  if (packed && packed.length === texts.length) return packed;
  const singles: string[] = [];
  for (const request of requests)
    singles.push(await translateOne(settings, request));
  return singles;
}

async function translatePacked(
  settings: Settings,
  sample: TranslationRequest,
  texts: readonly string[],
): Promise<string[] | null> {
  if (settings.engine === 'deepl') {
    return translateDeepLSentences(
      texts,
      sample.sourceLang,
      sample.targetLang,
      settings,
    );
  }
  if (settings.engine === 'openai') {
    return translateOpenAISentences(
      texts,
      sample.sourceLang,
      sample.targetLang,
      settings,
    );
  }
  return translateGoogleSentences(texts, sample.sourceLang, sample.targetLang);
}

async function translateOne(
  settings: Settings,
  request: TranslationRequest,
): Promise<string> {
  if (settings.engine === 'deepl') return translateWithDeepL(request, settings);
  if (settings.engine === 'openai')
    return translateWithOpenAI(request, settings);
  return translateWithGoogle(request);
}

async function withBackoff<T>(run: () => Promise<T>): Promise<T> {
  let wait = 500;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (!isRateLimited(error) || attempt === 3) throw error;
      await sleep(wait);
      wait *= 2;
    }
  }
  throw new Error('翻訳に失敗しました');
}

function isRateLimited(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /429|503|rate|too many|quota/i.test(message);
}
