import { describe, expect, it } from 'vitest';
import {
  fallbackNotice,
  isAsrTrack,
  languageMatches,
  selectCaptionTrack,
  shownTrackIsTargetLanguage,
} from '../src/core/captions/select-track';
import type { CaptionTrack } from '../src/core/types';
import { parseCaptionTracks } from '../src/platforms/youtube/player-response';

function track(
  languageCode: string,
  baseUrl: string,
  kind?: string,
): CaptionTrack {
  return {
    baseUrl,
    languageCode,
    ...(kind
      ? { kind, vssId: `a.${languageCode}` }
      : { vssId: `.${languageCode}` }),
  };
}

const tracks: CaptionTrack[] = [
  {
    baseUrl: 'https://example.com/ja-asr',
    languageCode: 'ja',
    kind: 'asr',
    vssId: 'a.ja',
  },
  {
    baseUrl: 'https://example.com/en-asr',
    languageCode: 'en',
    kind: 'asr',
    vssId: 'a.en',
  },
  { baseUrl: 'https://example.com/en', languageCode: 'en-US', vssId: '.en-US' },
  { baseUrl: 'https://example.com/zh', languageCode: 'zh-CN', vssId: '.zh-CN' },
];

describe('selectCaptionTrack', () => {
  it('matches regional codes, en-orig, and Chinese variants', () => {
    expect(languageMatches('en-US', 'en')).toBe(true);
    expect(languageMatches('en-GB', 'en')).toBe(true);
    expect(languageMatches('en-orig', 'en')).toBe(true);
    expect(languageMatches('zh-CN', 'zh-Hans')).toBe(true);
    expect(languageMatches('zh-Hant', 'zh-TW')).toBe(true);
    expect(languageMatches('ja', 'en')).toBe(false);
  });

  it('prefers a manual track over asr for the requested language', () => {
    expect(selectCaptionTrack(tracks, 'en')?.track.baseUrl).toBe(
      'https://example.com/en',
    );
    expect(selectCaptionTrack(tracks, 'en')?.fallback).toBe(false);
    expect(selectCaptionTrack(tracks, 'zh-Hans')?.track.languageCode).toBe(
      'zh-CN',
    );
    expect(selectCaptionTrack(tracks, 'ja')?.track.kind).toBe('asr');
    expect(
      isAsrTrack({ baseUrl: 'x', languageCode: 'en', vssId: 'a.en' }),
    ).toBe(true);
  });

  it('falls back to the video language when the requested one is missing', () => {
    const japaneseOnly: CaptionTrack[] = [
      { baseUrl: 'https://example.com/ja', languageCode: 'ja', vssId: '.ja' },
      {
        baseUrl: 'https://example.com/ja-asr',
        languageCode: 'ja',
        kind: 'asr',
        vssId: 'a.ja',
      },
    ];
    const choice = selectCaptionTrack(japaneseOnly, 'en', 'ja');
    if (!choice) throw new Error('expected a fallback track');
    expect(choice.fallback).toBe(true);
    expect(choice.track.baseUrl).toBe('https://example.com/ja');
    expect(fallbackNotice('en', choice)).toBe(
      '英語の字幕がないため、日本語の字幕を表示しています（利用可能: 日本語）',
    );
  });

  it('uses an asr track in another language when that is all the video has', () => {
    const onlyAsr: CaptionTrack[] = [
      {
        baseUrl: 'https://example.com/ja-asr',
        languageCode: 'ja',
        vssId: 'a.ja',
      },
    ];
    const choice = selectCaptionTrack(onlyAsr, 'en', 'ja');
    if (!choice) throw new Error('expected an asr fallback');
    expect(choice.fallback).toBe(true);
    expect(choice.track.kind).toBeUndefined();
    expect(isAsrTrack(choice.track)).toBe(true);
  });

  it('auto mode prefers a manual track that is not the target language', () => {
    expect(selectCaptionTrack(tracks, 'auto', 'ja')?.track.baseUrl).toBe(
      'https://example.com/en',
    );
    expect(selectCaptionTrack(tracks, 'auto', 'ja')?.fallback).toBe(false);
  });

  it('hides captions when the shown track matches the target language', () => {
    const japaneseOnly: CaptionTrack[] = [
      { baseUrl: 'https://example.com/ja', languageCode: 'ja', vssId: '.ja' },
      {
        baseUrl: 'https://example.com/ja-jp',
        languageCode: 'ja-JP',
        vssId: 'a.ja',
      },
    ];
    const fallback = selectCaptionTrack(japaneseOnly, 'en', 'ja');
    if (!fallback) throw new Error('expected fallback');
    expect(shownTrackIsTargetLanguage(fallback.track, 'ja')).toBe(true);
    expect(shownTrackIsTargetLanguage(fallback.track, 'ja-JP')).toBe(true);
    expect(
      shownTrackIsTargetLanguage(
        { baseUrl: 'x', languageCode: 'ja', vssId: 'a.ja' },
        'ja',
      ),
    ).toBe(true);

    const both = selectCaptionTrack(tracks, 'en', 'ja');
    if (!both) throw new Error('expected english');
    expect(both.track.languageCode).toBe('en-US');
    expect(shownTrackIsTargetLanguage(both.track, 'ja')).toBe(false);

    const explicitJapanese = selectCaptionTrack(japaneseOnly, 'ja', 'en');
    if (!explicitJapanese) throw new Error('expected japanese source');
    expect(shownTrackIsTargetLanguage(explicitJapanese.track, 'en')).toBe(
      false,
    );
  });

  it('prefers Spain, then any Spanish track, before another language', () => {
    const spanish = [
      track('es-419', 'https://example.com/419'),
      track('es-MX', 'https://example.com/mx', 'asr'),
      track('es', 'https://example.com/es', 'asr'),
      track('es-ES', 'https://example.com/es-es'),
      track('en', 'https://example.com/en'),
    ];
    expect(selectCaptionTrack(spanish, 'es-ES')?.track.baseUrl).toBe(
      'https://example.com/es-es',
    );
    expect(languageMatches('es-ES', 'es-419')).toBe(false);
    expect(languageMatches('es-MX', 'es')).toBe(true);
    const withoutSpain = spanish.filter(
      (item) => item.languageCode !== 'es-ES',
    );
    expect(selectCaptionTrack(withoutSpain, 'es-ES')?.track.languageCode).toBe(
      'es-419',
    );
    const onlyPlain = [track('es', 'https://example.com/es', 'asr')];
    expect(selectCaptionTrack(onlyPlain, 'es-ES')?.track.languageCode).toBe(
      'es',
    );
    expect(
      selectCaptionTrack([track('en', 'https://example.com/en')], 'es-ES')
        ?.fallback,
    ).toBe(true);
  });

  it('prefers Latin American Spanish in es-419, es-MX, es-US order', () => {
    const spanish = [
      track('es-ES', 'https://example.com/es-es'),
      track('es-AR', 'https://example.com/ar', 'asr'),
      track('es-US', 'https://example.com/us'),
      track('es-MX', 'https://example.com/mx', 'asr'),
      track('es', 'https://example.com/es'),
      track('es-419', 'https://example.com/419', 'asr'),
    ];
    expect(selectCaptionTrack(spanish, 'es-419')?.track.baseUrl).toBe(
      'https://example.com/419',
    );
    const no419 = spanish.filter((item) => item.languageCode !== 'es-419');
    expect(selectCaptionTrack(no419, 'es-419')?.track.languageCode).toBe(
      'es-MX',
    );
    const noMexico = no419.filter((item) => item.languageCode !== 'es-MX');
    expect(selectCaptionTrack(noMexico, 'es-419')?.track.languageCode).toBe(
      'es-US',
    );
    const noUs = noMexico.filter((item) => item.languageCode !== 'es-US');
    expect(selectCaptionTrack(noUs, 'es-419')?.track.languageCode).toBe(
      'es-AR',
    );
    const noLatam = noUs.filter((item) => item.languageCode !== 'es-AR');
    expect(selectCaptionTrack(noLatam, 'es-419')?.track.languageCode).toBe(
      'es-ES',
    );
    expect(languageMatches('es-MX', 'es-419')).toBe(true);
    expect(languageMatches('es-ES', 'es-419')).toBe(false);
    expect(
      selectCaptionTrack(
        [
          track('es', 'https://example.com/es', 'asr'),
          track('es', 'https://example.com/es-manual'),
        ],
        'es',
      )?.track.baseUrl,
    ).toBe('https://example.com/es-manual');
  });

  it('returns null when there are no tracks', () => {
    expect(selectCaptionTrack([], 'auto')).toBeNull();
    expect(selectCaptionTrack([], 'en')).toBeNull();
  });

  it('reads a.en versus .en from the player response', () => {
    const parsed = parseCaptionTracks({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            { baseUrl: 'https://example.com/asr', vssId: 'a.en' },
            {
              baseUrl: 'https://example.com/manual',
              vssId: '.en-orig',
              languageCode: 'en-orig',
            },
          ],
        },
      },
    });
    expect(parsed[0]).toMatchObject({
      languageCode: 'en',
      kind: 'asr',
      vssId: 'a.en',
    });
    const choice = selectCaptionTrack(parsed, 'en');
    expect(choice?.fallback).toBe(false);
    expect(choice?.track.baseUrl).toBe('https://example.com/manual');
  });
});
