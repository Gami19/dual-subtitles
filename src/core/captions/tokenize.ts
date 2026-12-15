import type { Token } from '../types';

const segmenters = new Map<string, Intl.Segmenter>();

export function tokenize(text: string, lang: string): Token[] {
  const segmenter = getSegmenter(lang);
  if (!segmenter) return tokenizeFallback(text);

  const tokens: Token[] = [];
  for (const part of segmenter.segment(text)) {
    if (!part.segment) continue;
    tokens.push({ text: part.segment, isWord: part.isWordLike === true });
  }
  return tokens.length > 0 ? tokens : tokenizeFallback(text);
}

function getSegmenter(lang: string): Intl.Segmenter | null {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function')
    return null;
  const key = !lang || lang === 'auto' ? 'en' : lang;
  const existing = segmenters.get(key);
  if (existing) return existing;
  try {
    const created = new Intl.Segmenter(key, { granularity: 'word' });
    segmenters.set(key, created);
    return created;
  } catch {
    return null;
  }
}

/** Strip Spanish inverted marks and trailing punctuation, then lowercase for the locale. */
export function normalizeLookupWord(word: string, lang: string): string {
  const stripped = word
    .normalize('NFC')
    .replace(/^[\s¿¡«»"'“”„]+/u, '')
    .replace(/[\s¿¡?!.,;:…"'“”»]+$/u, '');
  return stripped.toLocaleLowerCase(lookupLocale(lang));
}

function lookupLocale(lang: string): string {
  const value = lang.toLowerCase();
  if (value === 'es' || value.startsWith('es-')) return 'es';
  const [base] = value.split('-');
  return base || 'en';
}

/** Space-delimited fallback used when Intl.Segmenter is unavailable. */
export function tokenizeFallback(text: string): Token[] {
  const tokens: Token[] = [];
  const re = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
  let last = 0;
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > last)
      tokens.push({ text: text.slice(last, index), isWord: false });
    const word = match[0];
    if (word) tokens.push({ text: word, isWord: true });
    last = index + word.length;
  }
  if (last < text.length)
    tokens.push({ text: text.slice(last), isWord: false });
  return tokens;
}
