import { isRecord } from '../core/guard';
import {
  isTranslateResponse,
  TRANSLATE_MESSAGE,
  type TranslateResponse,
} from '../core/messages';
import type { TranslateMode } from '../core/types';
import { ja } from '../i18n/ja';

export async function requestTranslations(input: {
  texts: string[];
  sourceLang: string;
  targetLang: string;
  mode: TranslateMode;
  contexts?: string[];
}): Promise<TranslateResponse> {
  const response: unknown = await chrome.runtime.sendMessage({
    type: TRANSLATE_MESSAGE,
    ...input,
  });
  if (isTranslateResponse(response)) return response;
  if (isRecord(response) && typeof response.error === 'string') {
    return {
      translations: input.texts.map(() => ''),
      errors: input.texts.map(() => response.error as string),
    };
  }
  return {
    translations: input.texts.map(() => ''),
    errors: input.texts.map(() => ja.translateFailed),
  };
}
