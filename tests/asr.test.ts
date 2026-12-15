import { describe, expect, it } from 'vitest';
import {
  applyAsrPunctuation,
  extractTimedWords,
  mapPunctuationToCues,
  planWordBatches,
  prepareAsrCaptions,
  segmentAsrWords,
} from '../src/core/captions/asr';
import type { TimedWord } from '../src/core/types';

function word(text: string, startMs: number, endMs = startMs + 200): TimedWord {
  return { text, startMs, endMs };
}

describe('extractTimedWords', () => {
  it('splits on a silence using per-word offsets', () => {
    const words = extractTimedWords(
      JSON.stringify({
        events: [
          {
            tStartMs: 0,
            segs: [
              { utf8: 'hello', tOffsetMs: 0 },
              { utf8: ' world', tOffsetMs: 300 },
              { utf8: ' this', tOffsetMs: 600 },
            ],
          },
          {
            tStartMs: 2400,
            segs: [
              { utf8: 'is', tOffsetMs: 0 },
              { utf8: ' fun', tOffsetMs: 250 },
            ],
          },
        ],
      }),
    );
    const cues = segmentAsrWords(words);
    expect(cues.map((cue) => cue.text)).toEqual(['hello world this', 'is fun']);
    expect(cues[1]?.startMs).toBe(2400);
    expect(cues[0]?.endMs).toBeLessThan(2400);
  });

  it('drops words repeated by a rolling caption window', () => {
    const words = extractTimedWords(
      JSON.stringify({
        events: [
          {
            tStartMs: 0,
            segs: [
              { utf8: 'hello', tOffsetMs: 0 },
              { utf8: ' world', tOffsetMs: 400 },
            ],
          },
          {
            tStartMs: 500,
            segs: [
              { utf8: 'hello', tOffsetMs: 0 },
              { utf8: ' world', tOffsetMs: 400 },
              { utf8: ' today', tOffsetMs: 800 },
            ],
          },
        ],
      }),
    );
    expect(words.map((item) => item.text)).toEqual(['hello', 'world', 'today']);
    expect(segmentAsrWords(words).map((cue) => cue.text)).toEqual([
      'hello world today',
    ]);
  });

  it('keeps a later repeat of the same word', () => {
    const words = extractTimedWords(
      JSON.stringify({
        events: [
          { tStartMs: 0, segs: [{ utf8: 'the', tOffsetMs: 0 }] },
          { tStartMs: 8000, segs: [{ utf8: 'the', tOffsetMs: 0 }] },
        ],
      }),
    );
    expect(words).toHaveLength(2);
    expect(segmentAsrWords(words)).toHaveLength(2);
  });

  it('keeps a newly appended word', () => {
    const cues = prepareAsrCaptions(
      JSON.stringify({
        events: [
          { tStartMs: 0, segs: [{ utf8: 'hello', tOffsetMs: 0 }] },
          {
            tStartMs: 400,
            aAppend: 1,
            segs: [{ utf8: ' there', tOffsetMs: 0 }],
          },
        ],
      }),
    ).cues;
    expect(cues.map((cue) => cue.text)).toEqual(['hello there']);
  });

  it('ignores newline-only events and empty payloads', () => {
    expect(
      extractTimedWords('{"events":[{"tStartMs":0,"segs":[{"utf8":"\\n"}]}]}'),
    ).toEqual([]);
    expect(extractTimedWords('')).toEqual([]);
    expect(extractTimedWords('not json')).toEqual([]);
    expect(
      prepareAsrCaptions('<text start="0" dur="1">Hello</text>').cues[0]?.text,
    ).toBe('Hello');
  });

  it('splits a long run even without a pause', () => {
    const words = Array.from({ length: 20 }, (_, index) =>
      word(`w${index}`, index * 100, index * 100 + 100),
    );
    const cues = segmentAsrWords(words);
    expect(cues.length).toBeGreaterThan(1);
    expect(cues[0]?.text.split(' ')).toHaveLength(18);
  });

  it('joins CJK words without inserting spaces', () => {
    const cues = segmentAsrWords([
      word('今日', 0, 200),
      word('は', 200, 400),
      word('晴れ', 400, 700),
    ]);
    expect(cues.map((cue) => cue.text)).toEqual(['今日は晴れ']);
  });
});

describe('mapPunctuationToCues', () => {
  const words = [
    word('hello', 0, 300),
    word('world', 300, 700),
    word('this', 2000, 2300),
    word('is', 2300, 2700),
  ];

  it('maps sentence boundaries back onto the original times', () => {
    const cues = mapPunctuationToCues(words, 'Hello world.\nThis is.');
    expect(cues?.map((cue) => cue.text)).toEqual(['Hello world.', 'This is.']);
    expect(cues?.[0]?.startMs).toBe(0);
    expect(cues?.[0]?.endMs).toBe(700);
    expect(cues?.[1]?.startMs).toBe(2000);
    expect(cues?.[1]?.endMs).toBe(2700);
  });

  it('keeps Spanish inverted marks on the sentence they open', () => {
    const cues = mapPunctuationToCues(
      [word('Cómo', 0, 400), word('estás', 400, 800), word('Hola', 1600, 2000)],
      '¿Cómo estás?\n¡Hola!',
    );
    expect(cues?.map((cue) => cue.text)).toEqual(['¿Cómo estás?', '¡Hola!']);
  });

  it('rejects a transcript that changed the words', () => {
    expect(mapPunctuationToCues(words, 'Hello there.')).toBeNull();
    expect(mapPunctuationToCues(words, 'Hello world.')).toBeNull();
  });
});

describe('applyAsrPunctuation', () => {
  const words = [
    word('hello', 0, 300),
    word('world', 300, 700),
    word('later', 3000, 3400),
  ];

  it('falls back when the request fails or the words change', async () => {
    await expect(
      applyAsrPunctuation(words, async () => {
        throw new Error('offline');
      }),
    ).resolves.toBeNull();
    await expect(
      applyAsrPunctuation(words, async () => [
        { text: 'Totally different.', error: null },
      ]),
    ).resolves.toBeNull();
  });

  it('splits on the punctuated sentences and keeps later timing', async () => {
    expect(planWordBatches(words, 12).length).toBeGreaterThan(1);
    const cues = await applyAsrPunctuation(words, async () => [
      { text: 'Hello world.\nLater.', error: null },
    ]);
    expect(cues?.map((cue) => cue.text)).toEqual(['Hello world.', 'Later.']);
    expect(cues?.[1]?.startMs).toBe(3000);
  });
});
