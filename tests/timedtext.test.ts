import { describe, expect, it } from 'vitest';
import { parseCaptionTracks } from '../src/platforms/youtube/player-response';
import {
  inspectTimedTextUrl,
  isYouTubeTimedTextUrl,
  summarizeTimedText,
  TimedTextCache,
  toPlayerTrackOption,
} from '../src/platforms/youtube/timedtext';

const json3 = JSON.stringify({
  events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'Hello' }] }],
});

describe('timedtext urls', () => {
  it('accepts only the YouTube timedtext endpoint', () => {
    expect(
      isYouTubeTimedTextUrl(
        'https://www.youtube.com/api/timedtext?v=abc&lang=en',
      ),
    ).toBe(true);
    expect(isYouTubeTimedTextUrl('/api/timedtext?v=abc&lang=en')).toBe(true);
    expect(
      isYouTubeTimedTextUrl('https://www.youtube.com/api/stats/qoe?v=abc'),
    ).toBe(false);
    expect(
      isYouTubeTimedTextUrl('https://example.com/api/timedtext?v=abc'),
    ).toBe(false);
  });

  it('reads the video, language, kind, translation, and PO token', () => {
    const info = inspectTimedTextUrl(
      'https://www.youtube.com/api/timedtext?v=O_zcc6Xl12g&lang=en&kind=asr&pot=token&fmt=json3',
    );
    expect(info).toEqual({
      videoId: 'O_zcc6Xl12g',
      languageCode: 'en',
      translationLang: null,
      kind: 'asr',
      hasPot: true,
    });
    const translated = inspectTimedTextUrl(
      'https://www.youtube.com/api/timedtext?v=O_zcc6Xl12g&lang=en&tlang=ja&pot=',
    );
    expect(translated?.translationLang).toBe('ja');
    expect(translated?.hasPot).toBe(false);
  });

  it('summarizes whether a body actually parsed', () => {
    const url = 'https://www.youtube.com/api/timedtext?v=abc&lang=en&pot=1';
    expect(summarizeTimedText(url, json3)).toContain('cues=1');
    expect(summarizeTimedText(url, '')).toContain('bytes=0');
    expect(summarizeTimedText(url, '')).toContain('pot=yes');
  });
});

describe('TimedTextCache', () => {
  it('ignores empty bodies and YouTube translations, and prefers the matching kind', () => {
    let clock = 0;
    const cache = new TimedTextCache(8, () => {
      clock += 1;
      return clock;
    });
    const base = 'https://www.youtube.com/api/timedtext?v=vid';
    expect(cache.add(`${base}&lang=en`, '   ')).toBeNull();
    cache.add(`${base}&lang=en&tlang=ja&pot=1`, json3);
    cache.add(`${base}&lang=en&kind=asr&pot=1`, json3.replace('Hello', 'Auto'));
    cache.add(`${base}&lang=en&pot=1`, json3);
    expect(cache.find('vid', 'en', 'asr')?.url).toContain('kind=asr');
    expect(cache.find('vid', 'en')?.url).not.toContain('tlang');
    expect(cache.find('vid', 'en')?.url).not.toContain('kind=asr');
    expect(cache.find('other', 'en')).toBeNull();
  });

  it('keeps the newest capture', () => {
    let clock = 0;
    const cache = new TimedTextCache(8, () => {
      clock += 1;
      return clock;
    });
    const url = 'https://www.youtube.com/api/timedtext?v=vid&lang=ja&pot=1';
    cache.add(url, json3);
    cache.add(url, json3.replace('Hello', 'Second'));
    expect(cache.find('vid', 'ja')?.body).toContain('Second');
  });
});

describe('player track selection input', () => {
  it('keeps asr and vssId so the player loads the auto-generated track', () => {
    expect(
      toPlayerTrackOption({
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
        languageCode: 'en',
        kind: 'asr',
        vssId: 'a.en',
      }),
    ).toEqual({ languageCode: 'en', kind: 'asr', vssId: 'a.en' });
  });

  it('reads a flat captionTracks list', () => {
    const tracks = parseCaptionTracks({
      captions: {
        captionTracks: [
          {
            baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
            languageCode: 'en',
            kind: 'asr',
            vssId: 'a.en',
          },
        ],
      },
    });
    expect(tracks[0]).toMatchObject({
      languageCode: 'en',
      kind: 'asr',
      vssId: 'a.en',
    });
  });
});
