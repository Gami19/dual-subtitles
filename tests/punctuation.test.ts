import { describe, expect, it } from 'vitest';
import { parseModelPunctuation } from '../src/core/punctuation/parse-response';
import { punctuationCacheId } from '../src/core/punctuation/prompt';
import {
  compatibleChatCompletionsUrl,
  punctuationBatchChars,
  resolvePunctuationProvider,
} from '../src/core/punctuation/select';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import type { Settings } from '../src/core/types';

function settings(partial: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...partial };
}

describe('resolvePunctuationProvider', () => {
  it('tries Chrome AI, then Gemini, OpenAI, and a compatible endpoint', () => {
    expect(resolvePunctuationProvider(settings(), 'available')?.id).toBe(
      'chrome-ai',
    );
    expect(resolvePunctuationProvider(settings(), 'downloadable')).toBeNull();
    expect(
      resolvePunctuationProvider(settings({ geminiApiKey: 'g' }), 'unavailable')
        ?.id,
    ).toBe('gemini');
    expect(
      resolvePunctuationProvider(settings({ openaiApiKey: 'o' }), 'missing')
        ?.id,
    ).toBe('openai');
    expect(
      resolvePunctuationProvider(
        settings({
          compatibleBaseUrl: 'http://localhost:11434/v1',
          compatibleModel: 'llama3.2',
        }),
        'unavailable',
      )?.id,
    ).toBe('openai-compatible');
  });

  it('does not treat a downloadable Chrome model as ready for auto', () => {
    const resolved = resolvePunctuationProvider(
      settings({ punctuationProvider: 'chrome-ai' }),
      'downloadable',
    );
    expect(resolved).toEqual({
      id: 'chrome-ai',
      ready: false,
      detail: 'downloadable',
    });
  });

  it('requires a key or endpoint for an explicit provider', () => {
    expect(
      resolvePunctuationProvider(
        settings({ punctuationProvider: 'gemini' }),
        'available',
      )?.ready,
    ).toBe(false);
    expect(
      resolvePunctuationProvider(
        settings({ punctuationProvider: 'gemini', geminiApiKey: 'g' }),
        'unavailable',
      )?.ready,
    ).toBe(true);
    expect(
      resolvePunctuationProvider(
        settings({ punctuationProvider: 'openai-compatible' }),
        'available',
      )?.ready,
    ).toBe(false);
  });

  it('uses a short chunk size for Gemini Nano', () => {
    expect(punctuationBatchChars('auto')).toBe(480);
    expect(punctuationBatchChars('chrome-ai')).toBe(480);
    expect(punctuationBatchChars('gemini')).toBe(1400);
  });
});

describe('parseModelPunctuation', () => {
  it('strips fences and wrapping quotes', () => {
    expect(parseModelPunctuation('```text\nHello world.\n```')).toBe(
      'Hello world.',
    );
    expect(parseModelPunctuation('"Hello world."')).toBe('Hello world.');
    expect(parseModelPunctuation('  Hello world.  ')).toBe('Hello world.');
  });
});

describe('compatible endpoint URL', () => {
  it('appends chat completions once', () => {
    expect(compatibleChatCompletionsUrl('http://localhost:11434/v1')).toBe(
      'http://localhost:11434/v1/chat/completions',
    );
    expect(
      compatibleChatCompletionsUrl(
        'https://api.groq.com/openai/v1/chat/completions',
      ),
    ).toBe('https://api.groq.com/openai/v1/chat/completions');
  });

  it('keeps cache keys distinct per provider', () => {
    expect(punctuationCacheId('gemini', 'gemini-2.5-flash-lite')).not.toBe(
      punctuationCacheId('openai', 'gpt-4o-mini'),
    );
  });
});
