import {
  promptChromeAi,
  readChromeAiAvailability,
} from '../core/punctuation/chrome-ai';
import type { ConcretePunctuationProvider } from '../core/punctuation/select';
import type { Settings } from '../core/types';
import { punctuateWithGemini } from './providers/gemini';
import { punctuateWithOpenAI } from './providers/openai';
import { punctuateWithCompatible } from './providers/openai-compatible';

export async function punctuateWithResolvedProvider(
  text: string,
  settings: Settings,
  provider: ConcretePunctuationProvider,
): Promise<string> {
  if (provider === 'chrome-ai') return promptChromeAi(text);
  if (provider === 'gemini') return punctuateWithGemini(text, settings);
  if (provider === 'openai') return punctuateWithOpenAI(text, settings);
  return punctuateWithCompatible(text, settings);
}

export { readChromeAiAvailability };
