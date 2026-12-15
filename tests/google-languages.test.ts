import { describe, expect, it } from 'vitest';
import {
  deeplEndpoint,
  languageName,
  toDeepLLang,
  toGoogleLang,
} from '../src/core/translate/languages';
import {
  formatDictionary,
  formatWordMeaning,
  parseGoogleTranslate,
} from '../src/core/translate/parse-google';

describe('parseGoogleTranslate', () => {
  it('joins sentence chunks', () => {
    const parsed = parseGoogleTranslate([
      [
        ['こんにちは', 'Hello', null, null, 1],
        ['世界', ' world', null, null, 1],
      ],
      null,
      'en',
    ]);
    expect(parsed.text).toBe('こんにちは世界');
  });

  it('reads dictionary senses for a word', () => {
    const parsed = parseGoogleTranslate([
      [['銀行', 'bank']],
      [
        [
          'noun',
          ['バンク', '銀行', '土手', '堤'],
          [['銀行', ['bank']]],
          'bank',
        ],
        ['verb', ['置く']],
      ],
    ]);
    expect(formatDictionary(parsed.dictionary)).toBe(
      '名詞: バンク、銀行、土手\n動詞: 置く',
    );
    expect(formatWordMeaning(parsed)).toBe(
      '名詞: バンク、銀行、土手\n動詞: 置く',
    );
  });

  it('keeps the direct translation when the dictionary misses it', () => {
    const parsed = parseGoogleTranslate([
      [['こんにちは', 'hello', null, null, 10]],
      [['noun', ['今日は'], [['今日は', ['hello']]], 'hello', 1]],
    ]);
    expect(formatWordMeaning(parsed)).toBe('こんにちは\n名詞: 今日は');
  });

  it('rejects payloads that are not arrays', () => {
    expect(() => parseGoogleTranslate({ text: 'x' })).toThrow(/解釈できません/);
  });
});

describe('language codes', () => {
  it('maps Google and DeepL codes', () => {
    expect(toGoogleLang('zh-Hans')).toBe('zh-CN');
    expect(toGoogleLang('zh-Hant')).toBe('zh-TW');
    expect(toGoogleLang('en')).toBe('en');
    expect(toGoogleLang('es-ES')).toBe('es');
    expect(toGoogleLang('es-419')).toBe('es');
    expect(toGoogleLang('es-MX')).toBe('es');
    expect(toDeepLLang('es-ES', 'source')).toBe('ES');
    expect(toDeepLLang('es-ES', 'target')).toBe('ES');
    expect(toDeepLLang('es-419', 'target')).toBe('ES-419');
    expect(toDeepLLang('es-MX', 'source')).toBe('ES');
    expect(toDeepLLang('es-US', 'target')).toBe('ES-419');
    expect(languageName('es-ES')).toBe('スペイン語（スペイン）');
    expect(languageName('es-419')).toBe('スペイン語（中南米）');
    expect(languageName('es-MX')).toBe('スペイン語（中南米）');
    expect(toDeepLLang('en', 'source')).toBe('EN');
    expect(toDeepLLang('en', 'target')).toBe('EN-US');
    expect(toDeepLLang('en-GB', 'target')).toBe('EN-US');
    expect(toDeepLLang('ja', 'target')).toBe('JA');
    expect(toDeepLLang('th', 'target')).toBeNull();
    expect(deeplEndpoint('xxxx:fx')).toBe('https://api-free.deepl.com');
    expect(deeplEndpoint('paid-key')).toBe('https://api.deepl.com');
    expect(languageName('ja')).toBe('日本語');
  });
});
