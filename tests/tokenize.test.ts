import { describe, expect, it } from 'vitest';
import {
  normalizeLookupWord,
  tokenize,
  tokenizeFallback,
} from '../src/core/captions/tokenize';

describe('tokenize', () => {
  it('keeps the original text and marks words', () => {
    const text = "Hello, world! It's fine.";
    const tokens = tokenize(text, 'en');
    expect(tokens.map((token) => token.text).join('')).toBe(text);
    expect(
      tokens.filter((token) => token.isWord).map((token) => token.text),
    ).toContain('Hello');
    expect(tokens.find((token) => token.text === ',')?.isWord).toBe(false);
  });

  it('splits Spanish words and keeps accents and ñ', () => {
    const text = '¿Dónde está el niño?';
    const tokens = tokenize(text, 'es');
    expect(tokens.map((token) => token.text).join('')).toBe(text);
    expect(
      tokens.filter((token) => token.isWord).map((token) => token.text),
    ).toEqual(['Dónde', 'está', 'el', 'niño']);
    expect(tokens.some((token) => token.text === '¿' && !token.isWord)).toBe(
      true,
    );
  });

  it('lowercases Spanish lookups and strips inverted punctuation', () => {
    expect(normalizeLookupWord('¡Niño!', 'es-MX')).toBe('niño');
    expect(normalizeLookupWord('¿Dónde', 'es')).toBe('dónde');
    expect(normalizeLookupWord('ESTÁ', 'es-ES')).toBe('está');
  });

  it('falls back to a unicode word split', () => {
    const tokens = tokenizeFallback('café-au-lait, 123');
    expect(
      tokens.filter((token) => token.isWord).map((token) => token.text),
    ).toEqual(['café', 'au', 'lait', '123']);
    expect(tokens.map((token) => token.text).join('')).toBe(
      'café-au-lait, 123',
    );
  });
});
