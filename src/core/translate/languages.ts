import { isLatamCode, isSpanishCode } from '../captions/spanish';

const LANGUAGE_NAMES: Record<string, string> = {
  en: '英語',
  ja: '日本語',
  ko: '韓国語',
  'zh-hans': '中国語（簡体）',
  'zh-hant': '中国語（繁体）',
  es: 'スペイン語',
  fr: 'フランス語',
  de: 'ドイツ語',
  pt: 'ポルトガル語',
  it: 'イタリア語',
  ru: 'ロシア語',
  vi: 'ベトナム語',
  id: 'インドネシア語',
  th: 'タイ語',
  ar: 'アラビア語',
};

const DEEPL: Record<string, { source: string; target: string }> = {
  en: { source: 'EN', target: 'EN-US' },
  ja: { source: 'JA', target: 'JA' },
  ko: { source: 'KO', target: 'KO' },
  'zh-hans': { source: 'ZH', target: 'ZH-HANS' },
  'zh-hant': { source: 'ZH', target: 'ZH-HANT' },
  zh: { source: 'ZH', target: 'ZH' },
  de: { source: 'DE', target: 'DE' },
  fr: { source: 'FR', target: 'FR' },
  es: { source: 'ES', target: 'ES' },
  pt: { source: 'PT', target: 'PT-BR' },
  it: { source: 'IT', target: 'IT' },
  ru: { source: 'RU', target: 'RU' },
  id: { source: 'ID', target: 'ID' },
  tr: { source: 'TR', target: 'TR' },
  nl: { source: 'NL', target: 'NL' },
  pl: { source: 'PL', target: 'PL' },
  ar: { source: 'AR', target: 'AR' },
};

export function languageName(code: string): string {
  const key = code.toLowerCase();
  if (key === 'es-es') return 'スペイン語（スペイン）';
  if (key === 'es-419' || isLatamCode(key)) return 'スペイン語（中南米）';
  if (LANGUAGE_NAMES[key]) return LANGUAGE_NAMES[key];
  const base = key.split('-')[0] ?? key;
  return LANGUAGE_NAMES[base] ?? code;
}

export function toGoogleLang(code: string): string {
  const key = code.toLowerCase();
  if (key === 'auto') return 'auto';
  if (key === 'zh' || key === 'zh-hans' || key === 'zh-cn') return 'zh-CN';
  if (key === 'zh-hant' || key === 'zh-tw' || key === 'zh-hk') return 'zh-TW';
  if (isSpanishCode(key)) return 'es';
  return code;
}

export function toDeepLLang(
  code: string,
  role: 'source' | 'target',
): string | null {
  const key = code.toLowerCase();
  if (isSpanishCode(key)) {
    if (role === 'source') return 'ES';
    if (key === 'es' || key === 'es-es') return 'ES';
    return 'ES-419';
  }
  const direct = DEEPL[key];
  if (direct) return direct[role];
  const base = key.split('-')[0] ?? '';
  const fallback = DEEPL[base];
  return fallback ? fallback[role] : null;
}

export function deeplEndpoint(apiKey: string): string {
  return apiKey.endsWith(':fx')
    ? 'https://api-free.deepl.com'
    : 'https://api.deepl.com';
}
