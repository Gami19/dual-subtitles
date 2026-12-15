import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  toPublicSettings,
} from '../src/core/settings';

describe('normalizeSettings', () => {
  it('fills defaults for empty input', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('clamps font size and rejects unknown engines and languages', () => {
    const settings = normalizeSettings({
      enabled: false,
      sourceLang: 'en',
      targetLang: 'auto',
      fontSize: 99,
      engine: 'nope',
      deeplApiKey: '  key  ',
      openaiApiKey: '',
      openaiModel: '  ',
    });
    expect(settings.enabled).toBe(false);
    expect(settings.targetLang).toBe('ja');
    expect(settings.fontSize).toBe(40);
    expect(settings.engine).toBe('google');
    expect(settings.deeplApiKey).toBe('key');
    expect(settings.openaiModel).toBe('gpt-4o-mini');
    expect(settings.punctuateAsr).toBe(false);
  });

  it('keeps punctuation off by default and accepts a provider', () => {
    expect(normalizeSettings({}).punctuateAsr).toBe(false);
    expect(normalizeSettings({}).punctuationProvider).toBe('auto');
    expect(normalizeSettings({ punctuateAsr: true }).punctuateAsr).toBe(true);
    expect(
      normalizeSettings({ punctuationProvider: 'gemini' }).punctuationProvider,
    ).toBe('gemini');
    expect(
      normalizeSettings({ punctuationProvider: 'nope' }).punctuationProvider,
    ).toBe('auto');
    expect(normalizeSettings({ geminiModel: '' }).geminiModel).toBe(
      'gemini-2.5-flash-lite',
    );
    expect(
      normalizeSettings({ compatibleBaseUrl: 'http://localhost:11434/v1/' })
        .compatibleBaseUrl,
    ).toBe('http://localhost:11434/v1');
    expect(
      normalizeSettings({ compatibleBaseUrl: 'ftp://example.com' })
        .compatibleBaseUrl,
    ).toBe('');
  });

  it('keeps public settings free of API keys', () => {
    const settings = normalizeSettings({
      engine: 'openai',
      openaiApiKey: 'sk-test',
      targetLang: 'ja',
    });
    expect(toPublicSettings(settings)).toEqual({
      enabled: true,
      sourceLang: 'en',
      targetLang: 'ja',
      fontSize: 20,
      translationFontSize: 18,
      sentenceBreaks: true,
      maxWidth: 80,
      backgroundOpacity: 22,
      captionOrder: 'source-first',
      engine: 'openai',
      punctuateAsr: false,
      punctuationProvider: 'auto',
    });
  });
});
