import type { Cue, TimedWord } from '../types';
import type { Json3Event, Json3Transcript } from './parse';
import { decodeHtmlEntities, parseTranscript } from './parse';

export const ASR_PAUSE_MS = 600;
export const ASR_HARD_PAUSE_MS = 1200;
export const ASR_MIN_WORDS = 3;
export const ASR_MAX_WORDS = 18;
export const ASR_MAX_CHARS = 90;
export const ASR_MAX_DURATION_MS = 7000;
/** A word lasts at most this long, so a following silence stays visible as a pause. */
export const ASR_WORD_SPAN_MS = 450;
const ROLLING_TIME_MS = 2500;

const SENTENCE_END = /[.!?。！？]["')」』\]]*$/u;

/**
 * Turn auto-generated json3 into sentence-like cues.
 * Manual captions should keep using parseTranscript unchanged.
 */
export function prepareAsrCaptions(payload: string): {
  cues: Cue[];
  words: TimedWord[];
} {
  const words = extractTimedWords(payload);
  if (words.length > 0) return { cues: segmentAsrWords(words), words };
  const cues = parseTranscript(payload);
  return { cues, words: wordsFromCues(cues) };
}

export function extractTimedWords(payload: string): TimedWord[] {
  const trimmed = payload.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return [];
  let data: Json3Transcript;
  try {
    data = JSON.parse(trimmed) as Json3Transcript;
  } catch {
    return [];
  }
  const accepted: TimedWord[] = [];
  for (const event of data.events ?? []) {
    const incoming = wordsFromEvent(event);
    if (incoming.length === 0) continue;
    accepted.push(...dropRollingPrefix(accepted, incoming));
  }
  accepted.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return assignEnds(accepted);
}

/** Group timed words on silences, without letting a cue grow without bound. */
export function segmentAsrWords(words: readonly TimedWord[]): Cue[] {
  const groups: TimedWord[][] = [];
  let current: TimedWord[] = [];
  const flush = () => {
    if (current.length === 0) return;
    groups.push(current);
    current = [];
  };

  for (const word of words) {
    const previous = current.at(-1);
    if (previous) {
      const pause = Math.max(0, word.startMs - previous.endMs);
      const duration = word.endMs - (current[0]?.startMs ?? word.startMs);
      const chars = joinTimedWords(current).length + word.text.length + 1;
      const hardPause = pause >= ASR_HARD_PAUSE_MS;
      const softPause =
        pause >= ASR_PAUSE_MS && current.length >= ASR_MIN_WORDS;
      const tooLong =
        current.length >= ASR_MAX_WORDS ||
        chars > ASR_MAX_CHARS ||
        duration > ASR_MAX_DURATION_MS;
      if (hardPause || softPause || tooLong) flush();
    }
    current.push(word);
  }
  flush();
  return reindexCues(groups.map((group) => cueFromWords(group)));
}

export function joinTimedWords(words: readonly TimedWord[]): string {
  if (words.length === 0) return '';
  const cjkCount = words.filter((word) => isCjkText(word.text)).length;
  const joiner = cjkCount * 2 >= words.length ? '' : ' ';
  return words.map((word) => word.text).join(joiner);
}

/**
 * Map an OpenAI punctuation pass back onto the original timed words.
 * Returns null when the model added, removed, or reordered words.
 */
export function mapPunctuationToCues(
  words: readonly TimedWord[],
  punctuated: string,
): Cue[] | null {
  const aligned = alignPunctuation(words, punctuated);
  if (!aligned) return null;
  const groups: TimedWord[][] = [];
  let current: TimedWord[] = [];
  const flush = () => {
    if (current.length === 0) return;
    groups.push(current);
    current = [];
  };
  for (const word of aligned) {
    if (word.breakBefore && current.length > 0) flush();
    const previous = current.at(-1);
    if (previous) {
      const duration = word.endMs - (current[0]?.startMs ?? word.startMs);
      const chars = joinTimedWords(current).length + word.text.length + 1;
      if (
        current.length >= ASR_MAX_WORDS ||
        chars > ASR_MAX_CHARS ||
        duration > ASR_MAX_DURATION_MS
      ) {
        flush();
      }
    }
    current.push(word);
    if (SENTENCE_END.test(word.text)) flush();
  }
  flush();
  if (groups.length === 0) return null;
  return reindexCues(groups.map((group) => cueFromWords(group)));
}

export function planWordBatches(
  words: readonly TimedWord[],
  maxChars = 1200,
): TimedWord[][] {
  const batches: TimedWord[][] = [];
  let current: TimedWord[] = [];
  let chars = 0;
  for (const word of words) {
    const extra = word.text.length + 1;
    if (current.length > 0 && chars + extra > maxChars) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(word);
    chars += extra;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

export async function applyAsrPunctuation(
  words: readonly TimedWord[],
  punctuate: (
    texts: string[],
  ) => Promise<Array<{ text: string; error: string | null }>>,
  maxChars = 1200,
): Promise<Cue[] | null> {
  if (words.length === 0) return null;
  const batches = planWordBatches(words, maxChars);
  let response: Array<{ text: string; error: string | null }>;
  try {
    response = await punctuate(batches.map((batch) => joinTimedWords(batch)));
  } catch {
    return null;
  }
  if (response.length !== batches.length) return null;
  const cues: Cue[] = [];
  let applied = false;
  for (let index = 0; index < batches.length; index += 1) {
    const batch = batches[index];
    const item = response[index];
    if (!batch) continue;
    const mapped =
      item && !item.error && item.text
        ? mapPunctuationToCues(batch, item.text)
        : null;
    if (mapped) {
      applied = true;
      cues.push(...mapped);
    } else {
      cues.push(...segmentAsrWords(batch));
    }
  }
  return applied ? reindexCues(cues) : null;
}

interface DisplayWord extends TimedWord {
  breakBefore: boolean;
}

function alignPunctuation(
  words: readonly TimedWord[],
  punctuated: string,
): DisplayWord[] | null {
  let rest = punctuated.trim();
  const aligned: DisplayWord[] = [];
  for (const word of words) {
    const found = locateWord(rest, word.text);
    if (!found) return null;
    const leading = rest.slice(0, found.index);
    const punctuation = leading.replace(/\s+/g, '');
    const breakBefore = /\n/.test(leading);
    const { closers, openers } = splitSpanishMarks(punctuation);
    const text = openers + rest.slice(found.index, found.index + found.length);
    if (closers && aligned.length > 0) {
      const previous = aligned.at(-1);
      if (previous) previous.text += closers;
    }
    aligned.push({
      text,
      startMs: word.startMs,
      endMs: word.endMs,
      breakBefore,
    });
    rest = rest.slice(found.index + found.length);
  }
  if (rest.replace(/[\s\p{P}]+/gu, '') !== '') return null;
  const tail = rest.replace(/\s+/g, '');
  if (tail && aligned.length > 0) {
    const previous = aligned.at(-1);
    if (previous) previous.text += tail;
  }
  return aligned;
}

function splitSpanishMarks(punctuation: string): {
  closers: string;
  openers: string;
} {
  const match = /^([.!?。！？…"'“”»)\]]*)([¿¡«"“„(]*)$/u.exec(punctuation);
  if (!match) return { closers: punctuation, openers: '' };
  return { closers: match[1] ?? '', openers: match[2] ?? '' };
}

function locateWord(
  rest: string,
  word: string,
): { index: number; length: number } | null {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, 'giu');
  for (const match of rest.matchAll(re)) {
    const index = match.index ?? 0;
    const before = rest.slice(0, index);
    if (before.replace(/[\s\p{P}]+/gu, '') !== '') return null;
    const after = rest[index + match[0].length] ?? '';
    if (after && /[\p{L}\p{N}]/u.test(after)) continue;
    return { index, length: match[0].length };
  }
  return null;
}

function wordsFromEvent(event: Json3Event): TimedWord[] {
  const eventStart = event.tStartMs ?? 0;
  const segs = (event.segs ?? []).filter(
    (segment) => tokensOf(segment.utf8 ?? '').length > 0,
  );
  if (segs.length === 0) return [];
  const eventEnd =
    event.dDurationMs != null ? eventStart + event.dDurationMs : null;
  const words: TimedWord[] = [];
  for (let index = 0; index < segs.length; index += 1) {
    const segment = segs[index];
    const tokens = tokensOf(segment?.utf8 ?? '');
    if (!segment || tokens.length === 0) continue;
    const segStart = eventStart + (segment.tOffsetMs ?? 0);
    const next = segs[index + 1];
    const nextBoundary = next
      ? eventStart + (next.tOffsetMs ?? 0)
      : (eventEnd ?? segStart + tokens.length * 300);
    const span = Math.max(nextBoundary - segStart, tokens.length * 40);
    tokens.forEach((token, tokenIndex) => {
      const startMs =
        segStart + Math.round((span * tokenIndex) / Math.max(tokens.length, 1));
      words.push({ text: token, startMs, endMs: startMs });
    });
  }
  return words;
}

function dropRollingPrefix(
  accepted: readonly TimedWord[],
  incoming: readonly TimedWord[],
): TimedWord[] {
  const recent = accepted.slice(-24);
  const max = Math.min(recent.length, incoming.length);
  for (let length = max; length >= 1; length -= 1) {
    const suffix = recent.slice(-length);
    const prefix = incoming.slice(0, length);
    const textMatch = suffix.every((word, index) =>
      sameWord(word.text, prefix[index]?.text ?? ''),
    );
    if (!textMatch) continue;
    const firstSuffix = suffix[0];
    const firstPrefix = prefix[0];
    if (!firstSuffix || !firstPrefix) continue;
    const delta = Math.abs(firstSuffix.startMs - firstPrefix.startMs);
    if (length >= 2 && delta <= ROLLING_TIME_MS) return incoming.slice(length);
    if (length === 1 && delta <= 300) return incoming.slice(1);
  }
  return [...incoming];
}

function assignEnds(words: readonly TimedWord[]): TimedWord[] {
  return words.map((word, index) => {
    const next = words[index + 1];
    const gap = next
      ? Math.max(0, next.startMs - word.startMs)
      : ASR_WORD_SPAN_MS;
    const endMs = word.startMs + Math.min(Math.max(gap, 40), ASR_WORD_SPAN_MS);
    return { ...word, endMs };
  });
}

function cueFromWords(words: readonly TimedWord[]): Cue {
  const first = words[0];
  const last = words.at(-1);
  return {
    id: 'tmp',
    startMs: first?.startMs ?? 0,
    endMs: Math.max(last?.endMs ?? 0, (first?.startMs ?? 0) + 40),
    text: joinTimedWords(words),
  };
}

function reindexCues(cues: readonly Cue[]): Cue[] {
  return cues.map((cue, index) => ({ ...cue, id: `c${index}` }));
}

function wordsFromCues(cues: readonly Cue[]): TimedWord[] {
  const words: TimedWord[] = [];
  for (const cue of cues) {
    const tokens = tokensOf(cue.text);
    if (tokens.length === 0) continue;
    const span = Math.max(cue.endMs - cue.startMs, tokens.length * 40);
    tokens.forEach((token, index) => {
      const startMs = cue.startMs + Math.round((span * index) / tokens.length);
      const endMs =
        index + 1 < tokens.length
          ? cue.startMs + Math.round((span * (index + 1)) / tokens.length)
          : cue.endMs;
      words.push({
        text: token,
        startMs,
        endMs: Math.max(startMs + 40, endMs),
      });
    });
  }
  return words;
}

function tokensOf(text: string): string[] {
  return decodeHtmlEntities(text)
    .replace(/\n+/g, ' ')
    .split(/\s+/)
    .map((token) =>
      token
        .replace(/^[¿¡]+/u, '')
        .replace(/[.,;:!?…]+$/u, '')
        .trim(),
    )
    .filter(Boolean);
}

function sameWord(left: string, right: string): boolean {
  return foldWord(left) === foldWord(right);
}

function foldWord(word: string): string {
  const locale = /[ñáéíóúü¿¡]/iu.test(word) ? 'es' : 'en';
  return word.normalize('NFC').toLocaleLowerCase(locale);
}

function isCjkText(text: string): boolean {
  return /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u.test(
    text,
  );
}
