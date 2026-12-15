import { describe, expect, it } from 'vitest';
import { segmentAsrWords } from '../src/core/captions/asr';
import {
  isSentenceStart,
  segmentTimedWords,
  splitCueText,
} from '../src/core/captions/segment';
import type { TimedWord } from '../src/core/types';

function word(text: string, startMs: number, endMs = startMs + 280): TimedWord {
  return { text, startMs, endMs };
}

const sample = [
  'server',
  'dies',
  "What's",
  'another',
  'way',
  'you',
  'could',
  'design',
  'this',
  'And',
  'how',
  'does',
  'that',
  'piece',
  'actually',
  'work',
];

describe('isSentenceStart', () => {
  it('treats capitalized question and function words as new sentences', () => {
    expect(isSentenceStart("What's", 0)).toBe(true);
    expect(isSentenceStart('And', 0)).toBe(true);
    expect(isSentenceStart('How', 0)).toBe(true);
    expect(isSentenceStart('how', 0)).toBe(false);
    expect(isSentenceStart('I', 0)).toBe(false);
    expect(isSentenceStart('Google', 0)).toBe(false);
    expect(isSentenceStart('Google', 500)).toBe(true);
    expect(isSentenceStart('¿Cómo', 0)).toBe(true);
    expect(isSentenceStart('¡Hola', 0)).toBe(true);
  });
});

describe('segmentTimedWords', () => {
  it('splits the mixed asr line on capitalized sentence starts', () => {
    const words = sample.map((text, index) => word(text, index * 320));
    expect(segmentAsrWords(words).map((cue) => cue.text)).toEqual([
      'server dies',
      "What's another way you could design this",
      'And how does that piece actually work',
    ]);
  });

  it('keeps a short tail on the previous sentence instead of starting the next cue', () => {
    const words = [
      word('When', 0),
      word('the', 300),
      word('process', 600),
      word('crashes', 900),
      word('the', 1200),
      word('server', 1500),
      word('dies', 1800),
      word("What's", 2100),
      word('left', 2400),
    ];
    expect(
      segmentTimedWords(words).map((group) =>
        group.map((item) => item.text).join(' '),
      ),
    ).toEqual(['When the process crashes the server dies', "What's left"]);
  });

  it('does not merge across a long pause', () => {
    const words = [
      word('hello', 0, 200),
      word('world', 200, 400),
      word('this', 400, 700),
      word('is', 2400, 2600),
      word('fun', 2600, 2900),
    ];
    expect(
      segmentTimedWords(words).map((group) =>
        group.map((item) => item.text).join(' '),
      ),
    ).toEqual(['hello world this', 'is fun']);
  });

  it('splits Spanish inverted marks into their own sentences', () => {
    const words = [
      word('Hola', 0),
      word('¿Cómo', 400),
      word('estás', 700),
      word('¡Bien', 1100),
    ];
    expect(
      segmentTimedWords(words).map((group) =>
        group.map((item) => item.text).join(' '),
      ),
    ).toEqual(['Hola', '¿Cómo estás', '¡Bien']);
  });
});

describe('Spanish asr commentary', () => {
  const sentence =
    'sido un gran partido de muchos goles creo que la afición ha disfrutado mucho Hemos jugado';

  it('splits at Hemos and does not leave the fragment on that cue', () => {
    const words = sentence
      .split(' ')
      .map((text, index) => word(text, index * 280));
    const cues = segmentAsrWords(words).map((cue) => cue.text);
    expect(cues).toEqual([
      'sido un gran partido de muchos goles creo que la afición ha disfrutado mucho',
      'Hemos jugado',
    ]);
    expect(
      cues.some((cue) => cue.startsWith('sido') && cue.includes('Hemos')),
    ).toBe(false);
  });

  it('merges the lowercase fragment onto the previous sentence', () => {
    const words = ['El', 'equipo', 'marcó', ...sentence.split(' ')].map(
      (text, index) => word(text, index * 280),
    );
    const cues = segmentAsrWords(words).map((cue) => cue.text);
    expect(cues[0]?.startsWith('sido')).toBe(false);
    expect(cues.at(-1)).toBe('Hemos jugado');
    expect(
      cues.some((cue) => cue.includes('sido') && cue.includes('Hemos')),
    ).toBe(false);
  });
});

describe('splitCueText', () => {
  it('puts each detected sentence on its own line', () => {
    expect(
      splitCueText(
        "server dies What's another way you could design this And how does that piece actually work",
      ),
    ).toEqual([
      'server dies',
      "What's another way you could design this",
      'And how does that piece actually work',
    ]);
    expect(splitCueText('Hello world. How are you?')).toEqual([
      'Hello world.',
      'How are you?',
    ]);
    expect(splitCueText('¿Cómo estás? ¡Hola!')).toEqual([
      '¿Cómo estás?',
      '¡Hola!',
    ]);
    expect(splitCueText('サーバーが停止します。これは動きますか？')).toEqual([
      'サーバーが停止します。',
      'これは動きますか？',
    ]);
  });
});
