import { isRecord } from './guard';
import type { TranslateMode } from './types';

export const TRANSLATE_MESSAGE = 'dualsubs:translate' as const;
export const PUNCTUATE_MESSAGE = 'dualsubs:punctuate' as const;
export const PUNCTUATE_TEST_MESSAGE = 'dualsubs:punctuate-test' as const;
export const PUNCTUATION_SAMPLE = 'hello world this is a test it works well';

export interface TranslateRequestMessage {
  type: typeof TRANSLATE_MESSAGE;
  texts: string[];
  sourceLang: string;
  targetLang: string;
  mode: TranslateMode;
  contexts?: string[];
}

export interface TranslateResponse {
  translations: string[];
  errors: Array<string | null>;
}

export function isTranslateRequest(
  value: unknown,
): value is TranslateRequestMessage {
  if (!isRecord(value)) return false;
  if (value.type !== TRANSLATE_MESSAGE) return false;
  if (
    !Array.isArray(value.texts) ||
    !value.texts.every((item) => typeof item === 'string')
  )
    return false;
  if (
    typeof value.sourceLang !== 'string' ||
    typeof value.targetLang !== 'string'
  )
    return false;
  if (value.mode !== 'sentence' && value.mode !== 'word') return false;
  if (
    value.contexts != null &&
    (!Array.isArray(value.contexts) ||
      !value.contexts.every((item) => typeof item === 'string'))
  ) {
    return false;
  }
  return true;
}

export interface PunctuateRequestMessage {
  type: typeof PUNCTUATE_MESSAGE;
  texts: string[];
}

export function isPunctuateRequest(
  value: unknown,
): value is PunctuateRequestMessage {
  if (!isRecord(value)) return false;
  if (value.type !== PUNCTUATE_MESSAGE) return false;
  return (
    Array.isArray(value.texts) &&
    value.texts.every((item) => typeof item === 'string')
  );
}

export interface PunctuateTestResponse {
  ok: boolean;
  provider: string | null;
  text: string;
  error: string | null;
}

export function isPunctuateTestRequest(
  value: unknown,
): value is { type: typeof PUNCTUATE_TEST_MESSAGE } {
  return isRecord(value) && value.type === PUNCTUATE_TEST_MESSAGE;
}

export function isTranslateResponse(
  value: unknown,
): value is TranslateResponse {
  if (
    !isRecord(value) ||
    !Array.isArray(value.translations) ||
    !Array.isArray(value.errors)
  )
    return false;
  return (
    value.translations.every((item) => typeof item === 'string') &&
    value.errors.every((item) => item == null || typeof item === 'string')
  );
}
