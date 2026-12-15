import type { TimedWord } from '../types';

export const CUE_MAX_CHARS = 84;
export const CUE_MAX_DURATION_MS = 5000;
export const CUE_MAX_WORDS = 18;

const STARTERS = new Set([
  'what',
  "what's",
  'whats',
  'how',
  'why',
  'where',
  'when',
  'who',
  'whom',
  'whose',
  'which',
  'do',
  'does',
  'did',
  'is',
  'are',
  'am',
  'was',
  'were',
  'can',
  'could',
  'will',
  'would',
  'should',
  'shall',
  'may',
  'might',
  'have',
  'has',
  'had',
  'and',
  'but',
  'or',
  'so',
  'then',
  'if',
  'because',
  'the',
  'a',
  'an',
  'this',
  'that',
  'these',
  'those',
  'there',
  'it',
  'we',
  'you',
  'they',
  'he',
  'she',
  "let's",
  'lets',
  'qué',
  'que',
  'cómo',
  'como',
  'cuándo',
  'cuando',
  'dónde',
  'donde',
  'quién',
  'quien',
  'cuál',
  'cual',
  'cuánto',
  'cuanto',
  'por',
  'si',
  'pero',
  'entonces',
  'hemos',
  'han',
  'ha',
  'he',
  'hay',
  'está',
  'estan',
  'están',
  'estoy',
  'estamos',
  'soy',
  'eres',
  'creo',
  'porque',
  'también',
  'tambien',
  'además',
  'ademas',
  'aquí',
  'aqui',
  'ahora',
  'luego',
  'después',
  'despues',
  'yo',
  'él',
  'ella',
  'nosotros',
  'ellos',
]);

export interface SegmentLimits {
  maxChars: number;
  maxDurationMs: number;
  maxWords: number;
  hardPauseMs: number;
  softPauseMs: number;
  minWordsForSoftPause: number;
}

export const DEFAULT_SEGMENT_LIMITS: SegmentLimits = {
  maxChars: CUE_MAX_CHARS,
  maxDurationMs: CUE_MAX_DURATION_MS,
  maxWords: CUE_MAX_WORDS,
  hardPauseMs: 1200,
  softPauseMs: 600,
  minWordsForSoftPause: 3,
};

/**
 * A capitalized function word, question word, or inverted Spanish mark
 * starts a sentence. "I" and an unpaused proper noun do not.
 */
export function isSentenceStart(word: string, pauseMs: number): boolean {
  const raw = word.trim();
  if (/^[¿¡]/u.test(raw)) return true;
  const bare = bareWord(raw);
  if (!bare || bare === 'I' || bare === "I'm" || bare === 'I’m') return false;
  if (!isCapitalized(bare)) return false;
  if (STARTERS.has(fold(bare))) return true;
  return pauseMs >= 400;
}

export function endsSentence(word: string): boolean {
  return /[.!?。！？]["')」』\]]*$/u.test(word.trim());
}

/** Break a cue into sentences for display and for one-translation-per-line. */
export function splitCueText(text: string): string[] {
  const lines = text
    .split(/\n+/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const sentences: string[] = [];
  for (const line of lines.length > 0 ? lines : [text]) {
    sentences.push(...splitLine(line));
  }
  return sentences.length > 0 ? sentences : [text.trim()].filter(Boolean);
}

/**
 * Group timed words into caption cues.
 * Sentence starts and punctuation win over a long run. A short tail such as
 * "server dies" is merged back onto the previous cue when the break was not a pause.
 */
export function segmentTimedWords(
  words: readonly TimedWord[],
  join: (words: readonly TimedWord[]) => string = (group) =>
    group.map((word) => word.text).join(' '),
  limits: SegmentLimits = DEFAULT_SEGMENT_LIMITS,
): TimedWord[][] {
  const groups: { words: TimedWord[]; sealedBefore: boolean }[] = [];
  let current: TimedWord[] = [];
  let sealedBefore = false;
  const flush = (sealNext: boolean) => {
    if (current.length === 0) return;
    groups.push({ words: current, sealedBefore });
    current = [];
    sealedBefore = sealNext;
  };

  for (const word of words) {
    const previous = current.at(-1);
    if (previous) {
      const pause = Math.max(0, word.startMs - previous.endMs);
      const duration = word.endMs - (current[0]?.startMs ?? word.startMs);
      const chars = join(current).length + 1 + word.text.length;
      const hard = pause >= limits.hardPauseMs;
      const soft =
        pause >= limits.softPauseMs &&
        current.length >= limits.minWordsForSoftPause;
      const tooLong =
        current.length >= limits.maxWords ||
        chars > limits.maxChars ||
        duration > limits.maxDurationMs;
      const sentence =
        isSentenceStart(word.text, pause) || endsSentence(previous.text);
      if (hard || soft) flush(true);
      else if (sentence || tooLong) flush(false);
    }
    current.push(word);
  }
  flush(false);

  const merged: TimedWord[][] = [];
  for (const group of groups) {
    const previous = merged.at(-1);
    const first = group.words[0];
    const last = group.words.at(-1);
    const startsAsFragment =
      Boolean(first) &&
      !isSentenceStart(first?.text ?? '', 0) &&
      !/^[¿¡]/u.test(first?.text ?? '');
    const fragment =
      previous &&
      !group.sealedBefore &&
      first &&
      last &&
      startsAsFragment &&
      !endsSentence(last.text) &&
      (group.words.length <= 3 || /^[\p{Ll}]/u.test(first.text));
    if (fragment && previous) {
      const previousText = join(previous);
      const previousFull =
        previous.length >= limits.maxWords ||
        previousText.length >= limits.maxChars;
      const roomy = /^[\p{Ll}]/u.test(first.text) && !previousFull;
      const combined = join([...previous, ...group.words]);
      const duration =
        (group.words.at(-1)?.endMs ?? 0) - (previous[0]?.startMs ?? 0);
      if (
        previous.length + group.words.length <=
          limits.maxWords + (roomy ? 8 : 0) &&
        combined.length <= limits.maxChars + (roomy ? 48 : 0) &&
        duration <= limits.maxDurationMs + (roomy ? 2000 : 0)
      ) {
        previous.push(...group.words);
        continue;
      }
    }
    merged.push([...group.words]);
  }
  return merged.filter((group) => group.length > 0);
}

function splitLine(line: string): string[] {
  const cjk = line
    .split(/(?<=[。！？])/u)
    .map((part) => part.trim())
    .filter(Boolean);
  if (cjk.length > 1) return cjk.flatMap((part) => splitLatin(part));
  return splitLatin(line);
}

function splitLatin(line: string): string[] {
  const words = line.split(/\s+/u).filter(Boolean);
  if (words.length === 0) return [];
  const parts: string[][] = [];
  let current: string[] = [];
  for (const word of words) {
    if (
      current.length > 0 &&
      (isSentenceStart(word, 0) || endsSentence(current.at(-1) ?? ''))
    ) {
      parts.push(current);
      current = [];
    }
    current.push(word);
  }
  if (current.length > 0) parts.push(current);
  return parts.map((part) => part.join(' '));
}

function bareWord(word: string): string {
  return word
    .normalize('NFC')
    .replace(/^[¿¡"'“”«»]+/u, '')
    .replace(/[.,!?;:…"”»)]+$/u, '');
}

function isCapitalized(word: string): boolean {
  const first = [...word][0] ?? '';
  if (!/\p{L}/u.test(first)) return false;
  const lower = first.toLocaleLowerCase('en');
  const upper = first.toLocaleUpperCase('en');
  return first === upper && first !== lower;
}

function fold(word: string): string {
  return word.toLocaleLowerCase('es').replace(/['’]/g, "'").normalize('NFC');
}
