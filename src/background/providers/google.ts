import { sleep } from '../../core/async';
import { packDelimited, unpackDelimited } from '../../core/translate/align';
import { toGoogleLang } from '../../core/translate/languages';
import {
  formatWordMeaning,
  parseGoogleTranslate,
} from '../../core/translate/parse-google';
import type { TranslationRequest } from '../../core/types';

const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';

export async function translateWithGoogle(
  request: TranslationRequest,
): Promise<string> {
  const url = new URL(ENDPOINT);
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', toGoogleLang(request.sourceLang));
  url.searchParams.set('tl', toGoogleLang(request.targetLang));
  url.searchParams.append('dt', 't');
  if (request.mode === 'word') url.searchParams.append('dt', 'bd');
  url.searchParams.set('q', request.text);

  const response = await fetch(url, { method: 'GET' });
  if (!response.ok) throw new Error(`Google翻訳エラー (${response.status})`);
  const parsed = parseGoogleTranslate(await response.json());

  if (request.mode === 'word') {
    const meaning = formatWordMeaning(parsed);
    if (!meaning) throw new Error('翻訳結果が空です');
    await sleep(40);
    return meaning;
  }
  if (!parsed.text) throw new Error('翻訳結果が空です');
  await sleep(40);
  return parsed.text;
}

/** One request for several sentences. Null when the delimiter did not survive. */
export async function translateGoogleSentences(
  texts: readonly string[],
  sourceLang: string,
  targetLang: string,
): Promise<string[] | null> {
  if (texts.length === 0) return [];
  if (texts.length === 1) {
    const only = texts[0];
    if (!only) return [];
    return [
      await translateWithGoogle({
        text: only,
        sourceLang,
        targetLang,
        mode: 'sentence',
      }),
    ];
  }
  const translated = await translateWithGoogle({
    text: packDelimited(texts),
    sourceLang,
    targetLang,
    mode: 'sentence',
  });
  return unpackDelimited(translated, texts.length);
}
