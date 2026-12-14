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

  it('allows ASR punctuation only when an OpenAI key is saved', () => {
    expect(normalizeSettings({ punctuateAsr: true }).punctuateAsr).toBe(false);
    expect(
      normalizeSettings({ punctuateAsr: true, openaiApiKey: 'sk-test' })
        .punctuateAsr,
    ).toBe(true);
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
      engine: 'openai',
      punctuateAsr: false,
    });
  });
});
