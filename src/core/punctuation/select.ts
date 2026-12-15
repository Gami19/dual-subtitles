import type { PunctuationProviderId, Settings } from '../types';

export type ChromeAiAvailability =
  'available' | 'downloadable' | 'downloading' | 'unavailable' | 'missing';

export type ConcretePunctuationProvider = Exclude<
  PunctuationProviderId,
  'auto'
>;

export interface ResolvedPunctuationProvider {
  id: ConcretePunctuationProvider;
  ready: boolean;
  detail: string;
}

/**
 * Pick who punctuates. "auto" uses Chrome's on-device model only when it is
 * already downloaded, then a configured cloud or local endpoint.
 */
export function resolvePunctuationProvider(
  settings: Settings,
  chromeAi: ChromeAiAvailability,
): ResolvedPunctuationProvider | null {
  if (settings.punctuationProvider === 'auto') {
    if (chromeAi === 'available') {
      return { id: 'chrome-ai', ready: true, detail: 'available' };
    }
    if (settings.geminiApiKey) {
      return { id: 'gemini', ready: true, detail: settings.geminiModel };
    }
    if (settings.openaiApiKey) {
      return { id: 'openai', ready: true, detail: settings.openaiModel };
    }
    if (compatibleReady(settings)) {
      return {
        id: 'openai-compatible',
        ready: true,
        detail: settings.compatibleModel,
      };
    }
    return null;
  }
  if (settings.punctuationProvider === 'chrome-ai') {
    return {
      id: 'chrome-ai',
      ready: chromeAi === 'available',
      detail: chromeAi,
    };
  }
  if (settings.punctuationProvider === 'gemini') {
    return {
      id: 'gemini',
      ready: settings.geminiApiKey.length > 0,
      detail: settings.geminiModel,
    };
  }
  if (settings.punctuationProvider === 'openai') {
    return {
      id: 'openai',
      ready: settings.openaiApiKey.length > 0,
      detail: settings.openaiModel,
    };
  }
  return {
    id: 'openai-compatible',
    ready: compatibleReady(settings),
    detail: settings.compatibleModel,
  };
}

/** Gemini Nano's context is small, so auto and chrome-ai use shorter chunks. */
export function punctuationBatchChars(provider: PunctuationProviderId): number {
  return provider === 'chrome-ai' || provider === 'auto' ? 480 : 1400;
}

export function compatibleChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

function compatibleReady(settings: Settings): boolean {
  return (
    settings.compatibleBaseUrl.length > 0 && settings.compatibleModel.length > 0
  );
}
