import { applyAsrPunctuation } from '../core/captions/asr';
import { isRecord } from '../core/guard';
import { PUNCTUATE_MESSAGE } from '../core/messages';
import { punctuationBatchChars } from '../core/punctuation/select';
import { toPublicSettings } from '../core/settings';
import type { Cue, TimedWord } from '../core/types';
import { loadSettings } from '../storage/settings-store';

export async function punctuateAsrWords(
  words: readonly TimedWord[],
): Promise<Cue[] | null> {
  const settings = toPublicSettings(await loadSettings());
  return applyAsrPunctuation(
    words,
    requestPunctuation,
    punctuationBatchChars(settings.punctuationProvider),
  );
}

async function requestPunctuation(
  texts: string[],
): Promise<Array<{ text: string; error: string | null }>> {
  const response: unknown = await chrome.runtime.sendMessage({
    type: PUNCTUATE_MESSAGE,
    texts,
  });
  if (!Array.isArray(response) || response.length !== texts.length) {
    throw new Error('句読点の補完が応答しませんでした');
  }
  return response.map((item) => {
    if (!isRecord(item))
      return { text: '', error: '句読点の補完が応答しませんでした' };
    return {
      text: typeof item.text === 'string' ? item.text : '',
      error: typeof item.error === 'string' ? item.error : null,
    };
  });
}
