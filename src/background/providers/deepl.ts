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

  const body: Record<string, unknown> = {
    text: [request.text],
    target_lang: targetLang,
  };
  const sourceLang =
    request.sourceLang === 'auto'
      ? null
      : toDeepLLang(request.sourceLang, 'source');
  if (sourceLang) body.source_lang = sourceLang;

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
  const text = payload.translations?.[0]?.text?.trim();
  if (!text) throw new Error('DeepLの応答が空です');
  return text;
}
