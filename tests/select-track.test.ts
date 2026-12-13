import { describe, expect, it } from 'vitest';
import {
  languageMatches,
  selectCaptionTrack,
} from '../src/core/captions/select-track';
import type { CaptionTrack } from '../src/core/types';

const tracks: CaptionTrack[] = [
  { baseUrl: 'https://example.com/ja-asr', languageCode: 'ja', kind: 'asr' },
  { baseUrl: 'https://example.com/en-asr', languageCode: 'en', kind: 'asr' },
  { baseUrl: 'https://example.com/en', languageCode: 'en-US' },
  { baseUrl: 'https://example.com/zh', languageCode: 'zh-CN' },
];

describe('selectCaptionTrack', () => {
  it('matches regional and Chinese codes', () => {
    expect(languageMatches('en-US', 'en')).toBe(true);
    expect(languageMatches('zh-CN', 'zh-Hans')).toBe(true);
    expect(languageMatches('zh-Hant', 'zh-TW')).toBe(true);
    expect(languageMatches('ja', 'en')).toBe(false);
  });

  it('prefers a manual track for an explicit language and does not fall back', () => {
    expect(selectCaptionTrack(tracks, 'en')?.baseUrl).toBe(
      'https://example.com/en',
    );
    expect(selectCaptionTrack(tracks, 'zh-Hans')?.languageCode).toBe('zh-CN');
    expect(selectCaptionTrack(tracks, 'fr')).toBeNull();
  });

  it('auto mode prefers a manual track that is not the target language', () => {
    expect(selectCaptionTrack(tracks, 'auto', 'ja')?.baseUrl).toBe(
      'https://example.com/en',
    );
  });

  it('uses an auto-generated track when that is all the language has', () => {
    expect(selectCaptionTrack(tracks, 'ja')?.kind).toBe('asr');
  });

  it('returns null when there are no tracks', () => {
    expect(selectCaptionTrack([], 'auto')).toBeNull();
  });
});
