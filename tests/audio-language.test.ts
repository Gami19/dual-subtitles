import { describe, expect, it } from 'vitest';
import {
  audioMatchesTarget,
  detectDefaultAudioLanguage,
  gateCaptionsOnAudio,
  languageFromAudioTrackId,
} from '../src/core/captions/audio-language';

const englishAsr = {
  baseUrl: 'https://example.com/en',
  languageCode: 'en',
  kind: 'asr',
  vssId: 'a.en',
};

describe('languageFromAudioTrackId', () => {
  it('reads the language prefix from a YouTube audio track id', () => {
    expect(languageFromAudioTrackId('ja.4')).toBe('ja');
    expect(languageFromAudioTrackId('ja-JP.4')).toBe('ja-JP');
    expect(languageFromAudioTrackId('en-US.3')).toBe('en-US');
    expect(languageFromAudioTrackId('ja')).toBe('ja');
    expect(languageFromAudioTrackId('日本語')).toBeNull();
  });
});

describe('detectDefaultAudioLanguage', () => {
  it('prefers the adaptive format marked audioIsDefault', () => {
    const detection = detectDefaultAudioLanguage({
      streamingData: {
        adaptiveFormats: [
          {
            audioTrack: {
              id: 'en.1',
              audioIsDefault: false,
              displayName: 'English',
            },
          },
          {
            audioTrack: {
              id: 'ja.4',
              audioIsDefault: true,
              displayName: '日本語',
            },
          },
        ],
      },
      captions: {
        playerCaptionsTracklistRenderer: {
          defaultAudioTrackIndex: 0,
          audioTracks: [{ audioTrackId: 'en.1' }],
          captionTracks: [englishAsr],
        },
      },
      microformat: { playerMicroformatRenderer: { language: 'en' } },
      videoDetails: { audioLanguage: 'en' },
    });
    expect(detection).toEqual({
      languageCode: 'ja',
      source: 'default-audio-track',
    });
  });

  it('ignores audio tracks that are not the default', () => {
    const detection = detectDefaultAudioLanguage({
      streamingData: {
        adaptiveFormats: [
          { audioTrack: { id: 'ja.4', audioIsDefault: false } },
        ],
      },
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [englishAsr],
        },
      },
    });
    expect(detection).toEqual({ languageCode: 'en', source: 'asr-caption' });
  });

  it('uses audioTracks and defaultAudioTrackIndex when no default adaptive format exists', () => {
    const detection = detectDefaultAudioLanguage({
      captions: {
        playerCaptionsTracklistRenderer: {
          defaultAudioTrackIndex: 1,
          audioTracks: [{ audioTrackId: 'en.1' }, { audioTrackId: 'ja-JP.4' }],
          captionTracks: [englishAsr],
        },
      },
    });
    expect(detection).toEqual({
      languageCode: 'ja-JP',
      source: 'audio-tracks',
    });
  });

  it('uses hasDefaultTrack when the index does not point at a track', () => {
    const detection = detectDefaultAudioLanguage({
      captions: {
        playerCaptionsTracklistRenderer: {
          defaultAudioTrackIndex: 5,
          audioTracks: [{ audioTrackId: 'ja.4', hasDefaultTrack: true }],
        },
      },
    });
    expect(detection).toEqual({ languageCode: 'ja', source: 'audio-tracks' });
  });

  it('uses the asr caption language, including a vssId without languageCode', () => {
    const detection = detectDefaultAudioLanguage({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [{ baseUrl: 'https://example.com/ja', vssId: 'a.ja' }],
        },
      },
    });
    expect(detection).toEqual({ languageCode: 'ja', source: 'asr-caption' });
  });

  it('falls back to microformat, then videoDetails', () => {
    expect(
      detectDefaultAudioLanguage({
        microformat: { playerMicroformatRenderer: { audioLanguage: 'ja-JP' } },
        videoDetails: { language: 'en' },
      }),
    ).toEqual({ languageCode: 'ja-JP', source: 'microformat' });
    expect(
      detectDefaultAudioLanguage({
        videoDetails: { audioLanguage: 'en' },
      }),
    ).toEqual({ languageCode: 'en', source: 'video-details' });
    expect(detectDefaultAudioLanguage({})).toEqual({
      languageCode: null,
      source: 'none',
    });
  });
});

describe('gateCaptionsOnAudio', () => {
  const japaneseAudio = {
    streamingData: {
      adaptiveFormats: [{ audioTrack: { id: 'ja.4', audioIsDefault: true } }],
    },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [englishAsr],
      },
    },
  };

  it('skips when the default audio language matches the target, including regional codes', () => {
    expect(audioMatchesTarget('ja-JP', 'ja')).toBe(true);
    expect(audioMatchesTarget('en-US', 'en')).toBe(true);
    expect(audioMatchesTarget('en', 'ja')).toBe(false);
    expect(gateCaptionsOnAudio(japaneseAudio, 'ja')).toMatchObject({
      action: 'skip',
      detection: { languageCode: 'ja', source: 'default-audio-track' },
    });
    expect(gateCaptionsOnAudio(japaneseAudio, 'ja-JP').action).toBe('skip');
  });

  it('loads captions when the spoken language is not the translation target', () => {
    expect(
      gateCaptionsOnAudio(
        {
          streamingData: {
            adaptiveFormats: [
              { audioTrack: { id: 'en-US.4', audioIsDefault: true } },
            ],
          },
        },
        'ja',
      ),
    ).toMatchObject({
      action: 'load',
      detection: { languageCode: 'en-US', source: 'default-audio-track' },
    });
  });

  it('loads when the spoken language is unknown so the caption-track check can decide', () => {
    expect(
      gateCaptionsOnAudio({ videoDetails: { title: 'untitled' } }, 'ja').action,
    ).toBe('load');
  });

  it('skips reliable audio that is neither English nor Spanish', () => {
    expect(
      gateCaptionsOnAudio(
        {
          streamingData: {
            adaptiveFormats: [
              { audioTrack: { id: 'ko.4', audioIsDefault: true } },
            ],
          },
          captions: {
            playerCaptionsTracklistRenderer: {
              captionTracks: [englishAsr],
            },
          },
        },
        'ja',
      ),
    ).toMatchObject({
      action: 'skip',
      reason: 'unsupported-audio',
      detection: { languageCode: 'ko', source: 'default-audio-track' },
    });
  });

  it('does not skip on microformat alone when the audio language is unreliable', () => {
    expect(
      gateCaptionsOnAudio(
        {
          microformat: { playerMicroformatRenderer: { audioLanguage: 'ko' } },
        },
        'ja',
      ).action,
    ).toBe('load');
  });
});
