import { deeplEndpoint, toDeepLLang } from '../../core/translate/languages';
import type { Settings, TranslationRequest } from '../../core/types';

interface DeepLResponse {
  translations?: Array<{ text?: string }>;
  message?: string;
}

export async function translateWithDeepL(
  request: TranslationRequest,
  settings: Settings,
): Promise<string> {
  const apiKey = settings.deeplApiKey.trim();
  if (!apiKey) throw new Error('DeepLのAPIキーが未設定です');

  const targetLang = toDeepLLang(request.targetLang, 'target');
  if (!targetLang)
    throw new Error(
      `DeepLは「${request.targetLang}」への翻訳に対応していません`,
    );

  const translated = await translateDeepLTexts(
    [request.text],
    request.sourceLang,
    targetLang,
    apiKey,
  );
  return translated[0] ?? '';
}

export async function translateDeepLSentences(
  texts: readonly string[],
  sourceLang: string,
  targetLangCode: string,
  settings: Settings,
): Promise<string[] | null> {
  const apiKey = settings.deeplApiKey.trim();
  if (!apiKey) throw new Error('DeepLのAPIキーが未設定です');
  const targetLang = toDeepLLang(targetLangCode, 'target');
  if (!targetLang)
    throw new Error(`DeepLは「${targetLangCode}」への翻訳に対応していません`);
  const translated = await translateDeepLTexts(
    texts,
    sourceLang,
    targetLang,
    apiKey,
  );
  return translated.length === texts.length ? translated : null;
}

async function translateDeepLTexts(
  texts: readonly string[],
  sourceLang: string,
  targetLang: string,
  apiKey: string,
): Promise<string[]> {
  const body: Record<string, unknown> = {
    text: [...texts],
    target_lang: targetLang,
  };
  const source =
    sourceLang === 'auto' ? null : toDeepLLang(sourceLang, 'source');
  if (source) body.source_lang = source;

  const response = await fetch(`${deeplEndpoint(apiKey)}/v2/translate`, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  let payload: DeepLResponse = {};
  try {
    payload = (await response.json()) as DeepLResponse;
  } catch {
    payload = {};
  }
  if (!response.ok) throw new Error(`DeepLエラー (${response.status})`);
  const translated = (payload.translations ?? []).map(
    (item) => item.text?.trim() ?? '',
  );
  if (translated.length !== texts.length || translated.some((item) => !item)) {
    throw new Error('DeepLの応答が空です');
  }
  return translated;
}
