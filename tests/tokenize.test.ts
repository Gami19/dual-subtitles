import { describe, expect, it } from 'vitest';
import { tokenize, tokenizeFallback } from '../src/core/captions/tokenize';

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
