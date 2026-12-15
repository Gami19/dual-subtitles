/** Shared instructions for every punctuation provider. */
export const PUNCTUATION_SYSTEM_PROMPT = [
  'You restore punctuation to an automatic speech-recognition transcript.',
  'Do not translate.',
  'Do not add, remove, merge, or reorder words.',
  'Keep every original word in order.',
  'You may fix capitalization and insert punctuation.',
  'Put each sentence on its own line.',
  'Return only the punctuated transcript.',
].join(' ');

export function punctuationCacheId(
  provider: 'chrome-ai' | 'gemini' | 'openai' | 'openai-compatible',
  detail: string,
): string {
  return `punctuate:${provider}:${detail}`;
}
