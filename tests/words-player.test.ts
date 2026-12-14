import { describe, expect, it } from 'vitest';
import { runPool } from '../src/core/async';
import { formatTimestamp } from '../src/core/time';
import { createSavedWord, isSavedWord, sanitizeWords } from '../src/core/words';
import { parseCaptionTracks } from '../src/platforms/youtube/player-response';
import { getYouTubeVideoId, watchUrlAt } from '../src/platforms/youtube/url';

describe('words and timestamps', () => {
  it('formats timestamps and builds a canonical watch URL', () => {
    expect(formatTimestamp(65)).toBe('1:05');
    expect(formatTimestamp(3661)).toBe('1:01:01');
    expect(formatTimestamp(-4)).toBe('0:00');
    const url = new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL');
    expect(getYouTubeVideoId(url)).toBe('dQw4w9WgXcQ');
    expect(
      getYouTubeVideoId(new URL('https://www.youtube.com/feed/subscriptions')),
    ).toBeNull();
    expect(watchUrlAt('dQw4w9WgXcQ', 12.9)).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s',
    );
  });

  it('normalizes saved words and drops invalid records', () => {
    const word = createSavedWord({
      word: ' bank ',
      meaning: '土手',
      sentence: 'the river bank',
      sentenceTranslation: '川岸',
      videoId: 'dQw4w9WgXcQ',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      timestampSec: 12.8,
      sourceLang: 'en',
      targetLang: 'ja',
      createdAt: 10,
    });
    expect(word.word).toBe('bank');
    expect(word.timestampSec).toBe(12);
    expect(isSavedWord(word)).toBe(true);
    expect(sanitizeWords([word, { word: 'nope' }, null])).toEqual([word]);
    expect(() =>
      createSavedWord({
        word: '   ',
        meaning: '',
        sentence: '',
        sentenceTranslation: '',
        videoId: 'x',
        videoUrl: 'x',
        timestampSec: 0,
        sourceLang: 'en',
        targetLang: 'ja',
      }),
    ).toThrow(/空です/);
  });
});

describe('parseCaptionTracks', () => {
  it('reads manual and asr tracks from a player response', () => {
    const tracks = parseCaptionTracks({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            {
              baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
              languageCode: 'en',
              vssId: '.en',
              name: { simpleText: '英語' },
            },
            {
              baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=ja',
              languageCode: 'ja',
              kind: 'asr',
              name: { runs: [{ text: '日本語' }, { text: '（自動生成）' }] },
            },
            { languageCode: 'fr' },
          ],
        },
      },
    });
    expect(tracks).toEqual([
      {
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
        languageCode: 'en',
        vssId: '.en',
        name: '英語',
      },
      {
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=ja',
        languageCode: 'ja',
        kind: 'asr',
        name: '日本語（自動生成）',
      },
    ]);
    expect(parseCaptionTracks({})).toEqual([]);
  });
});

describe('runPool', () => {
  it('limits concurrency', async () => {
    let current = 0;
    let max = 0;
    await runPool([1, 2, 3, 4, 5], 2, async () => {
      current += 1;
      max = Math.max(max, current);
      await new Promise((resolve) => setTimeout(resolve, 20));
      current -= 1;
    });
    expect(max).toBeLessThanOrEqual(2);
    expect(max).toBe(2);
  });
});
