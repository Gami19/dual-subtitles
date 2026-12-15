import {
  isPunctuateRequest,
  isPunctuateTestRequest,
  isTranslateRequest,
  PUNCTUATION_SAMPLE,
  type PunctuateTestResponse,
  type TranslateResponse,
} from '../core/messages';
import { punctuationCacheId } from '../core/punctuation/prompt';
import { resolvePunctuationProvider } from '../core/punctuation/select';
import { translateBatch } from '../core/translate/batch';
import { engineCacheId, MemoryTranslationCache } from '../core/translate/cache';
import type { Settings, TranslationRequest } from '../core/types';
import { loadCache, saveCache } from '../storage/cache-store';
import { loadSettings } from '../storage/settings-store';
import { translateWithDeepL } from './providers/deepl';
import { translateWithGoogle } from './providers/google';
import { translateWithOpenAI } from './providers/openai';
import {
  punctuateWithResolvedProvider,
  readChromeAiAvailability,
} from './punctuation';

const MAX_TEXTS = 80;

chrome.runtime.onMessage.addListener(
  (message: unknown, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return;
    if (isPunctuateTestRequest(message)) {
      void punctuateSample().then(sendResponse);
      return true;
    }
    if (isPunctuateRequest(message)) {
      void punctuateRequest(message.texts).then(sendResponse);
      return true;
    }
    if (!isTranslateRequest(message)) return;

    void (async () => {
      if (message.texts.length > MAX_TEXTS) {
        sendResponse(
          failure(message.texts.length, '一度に翻訳できる行数を超えています'),
        );
        return;
      }
      try {
        const settings = await loadSettings();
        const cache = MemoryTranslationCache.from(await loadCache());
        const results = await translateBatch(toRequests(message), {
          engineId: engineCacheId(settings.engine, settings.openaiModel),
          cache,
          concurrency: settings.engine === 'google' ? 3 : 2,
          translate: (request) => translateWithSettings(settings, request),
        });
        await saveCache(cache.toJSON());
        const response: TranslateResponse = {
          translations: results.map((result) => result.text),
          errors: results.map((result) => result.error),
        };
        sendResponse(response);
      } catch (error) {
        const messageText =
          error instanceof Error ? error.message : '翻訳に失敗しました';
        sendResponse(failure(message.texts.length, messageText));
      }
    })();

    return true;
  },
);

function toRequests(message: {
  texts: string[];
  sourceLang: string;
  targetLang: string;
  mode: TranslationRequest['mode'];
  contexts?: string[];
}): TranslationRequest[] {
  return message.texts.map((text, index) => ({
    text,
    sourceLang: message.sourceLang,
    targetLang: message.targetLang,
    mode: message.mode,
    context: message.contexts?.[index],
  }));
}

async function translateWithSettings(
  settings: Settings,
  request: TranslationRequest,
): Promise<string> {
  if (settings.engine === 'deepl') return translateWithDeepL(request, settings);
  if (settings.engine === 'openai')
    return translateWithOpenAI(request, settings);
  return translateWithGoogle(request);
}

async function punctuateRequest(
  texts: string[],
): Promise<Array<{ text: string; error: string | null }>> {
  if (texts.length > MAX_TEXTS) {
    return texts.map(() => ({
      text: '',
      error: '一度に処理できる行数を超えています',
    }));
  }
  try {
    const settings = await loadSettings();
    const chromeAi = await readChromeAiAvailability();
    const resolved = resolvePunctuationProvider(settings, chromeAi);
    if (!resolved?.ready) {
      const error = resolved
        ? '選んだ句読点エンジンはまだ使えません'
        : '使える句読点エンジンがありません';
      return texts.map(() => ({ text: '', error }));
    }
    const cache = MemoryTranslationCache.from(await loadCache());
    const results = await translateBatch(
      texts.map((text) => ({
        text,
        sourceLang: 'auto',
        targetLang: 'auto',
        mode: 'sentence' as const,
      })),
      {
        engineId: punctuationCacheId(resolved.id, resolved.detail),
        cache,
        concurrency: resolved.id === 'chrome-ai' ? 1 : 2,
        translate: (request) =>
          punctuateWithResolvedProvider(request.text, settings, resolved.id),
      },
    );
    await saveCache(cache.toJSON());
    return results;
  } catch (error) {
    const messageText =
      error instanceof Error ? error.message : '句読点の補完に失敗しました';
    return texts.map(() => ({ text: '', error: messageText }));
  }
}

async function punctuateSample(): Promise<PunctuateTestResponse> {
  const result = await punctuateRequest([PUNCTUATION_SAMPLE]);
  const first = result[0];
  const settings = await loadSettings();
  const resolved = resolvePunctuationProvider(
    settings,
    await readChromeAiAvailability(),
  );
  return {
    ok: Boolean(first?.text) && !first?.error,
    provider: resolved?.id ?? null,
    text: first?.text ?? '',
    error: first?.error ?? null,
  };
}

function failure(count: number, message: string): TranslateResponse {
  return {
    translations: Array.from({ length: count }, () => ''),
    errors: Array.from({ length: count }, () => message),
  };
}
