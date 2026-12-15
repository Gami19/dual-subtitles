import { parseCaptionTracks } from '../../platforms/youtube/player-response';
import { isRecord } from '../guard';
import { isAllowedSourceLanguage } from './allowed-languages';
import { isAsrTrack, languageMatches, trackLanguageCode } from './select-track';

/**
 * Spoken-language signals, highest priority first:
 * 1. streamingData.adaptiveFormats[].audioTrack with audioIsDefault
 *    (id "ja.4" or "ja-JP.4"; the language is the part before the last ".digits")
 * 2. captions.playerCaptionsTracklistRenderer.audioTracks[defaultAudioTrackIndex]
 *    (audioTrackId, else the entry with hasDefaultTrack)
 * 3. the auto-generated caption track (ASR is generated from the spoken audio)
 * 4. microformat.playerMicroformatRenderer audioLanguage, then language
 * 5. videoDetails audioLanguage, then language
 */
export type AudioLanguageSource =
  | 'default-audio-track'
  | 'audio-tracks'
  | 'asr-caption'
  | 'microformat'
  | 'video-details'
  | 'none';

export interface AudioLanguageDetection {
  languageCode: string | null;
  source: AudioLanguageSource;
}

export function detectDefaultAudioLanguage(
  response: unknown,
): AudioLanguageDetection {
  if (!isRecord(response)) return { languageCode: null, source: 'none' };
  const fromDefault = languageFromAdaptiveFormats(response);
  if (fromDefault)
    return { languageCode: fromDefault, source: 'default-audio-track' };
  const fromList = languageFromAudioTrackList(response);
  if (fromList) return { languageCode: fromList, source: 'audio-tracks' };
  const fromAsr = languageFromAsrCaption(response);
  if (fromAsr) return { languageCode: fromAsr, source: 'asr-caption' };
  const fromMicroformat = languageFromMicroformat(response);
  if (fromMicroformat)
    return { languageCode: fromMicroformat, source: 'microformat' };
  const fromDetails = languageFromVideoDetails(response);
  if (fromDetails)
    return { languageCode: fromDetails, source: 'video-details' };
  return { languageCode: null, source: 'none' };
}

export function audioMatchesTarget(
  languageCode: string | null,
  targetLang: string,
): boolean {
  if (!languageCode) return false;
  return languageMatches(languageCode, targetLang);
}

/** Spoken-language signals trusted enough to hide captions before a track is chosen. */
export const RELIABLE_AUDIO_SOURCES = [
  'default-audio-track',
  'audio-tracks',
  'asr-caption',
] as const satisfies readonly AudioLanguageSource[];

export function isReliableAudioSource(source: AudioLanguageSource): boolean {
  return (RELIABLE_AUDIO_SOURCES as readonly string[]).includes(source);
}

export type AudioCaptionGate =
  | {
      action: 'skip';
      reason: 'target-language' | 'unsupported-audio';
      detection: AudioLanguageDetection;
    }
  | { action: 'load'; detection: AudioLanguageDetection };

/**
 * Skip caption fetch when the spoken language is the translation target,
 * or when a reliable signal says it is neither English nor Spanish.
 * microformat and videoDetails are not reliable enough to skip on their own.
 */
export function gateCaptionsOnAudio(
  response: unknown,
  targetLang: string,
): AudioCaptionGate {
  const detection = detectDefaultAudioLanguage(response);
  if (audioMatchesTarget(detection.languageCode, targetLang)) {
    return { action: 'skip', reason: 'target-language', detection };
  }
  if (
    detection.languageCode &&
    isReliableAudioSource(detection.source) &&
    !isAllowedSourceLanguage(detection.languageCode)
  ) {
    return { action: 'skip', reason: 'unsupported-audio', detection };
  }
  return { action: 'load', detection };
}

/** "ja.4" and "ja-JP.4" are audio track ids. A bare "ja" is accepted too. */
export function languageFromAudioTrackId(id: string): string | null {
  const match = /^([a-z]{2,3}(?:-[a-z0-9]+)*)(?:\.\d+)?$/i.exec(id.trim());
  return match?.[1] ?? null;
}

function languageFromAdaptiveFormats(
  response: Record<string, unknown>,
): string | null {
  const streaming = response.streamingData;
  if (!isRecord(streaming) || !Array.isArray(streaming.adaptiveFormats))
    return null;
  for (const format of streaming.adaptiveFormats) {
    if (!isRecord(format) || !isRecord(format.audioTrack)) continue;
    if (format.audioTrack.audioIsDefault !== true) continue;
    const id =
      typeof format.audioTrack.id === 'string' ? format.audioTrack.id : '';
    const language = languageFromAudioTrackId(id);
    if (language) return language;
  }
  return null;
}

function languageFromAudioTrackList(
  response: Record<string, unknown>,
): string | null {
  const captions = response.captions;
  if (!isRecord(captions)) return null;
  const renderer = captions.playerCaptionsTracklistRenderer;
  if (!isRecord(renderer) || !Array.isArray(renderer.audioTracks)) return null;
  const index =
    typeof renderer.defaultAudioTrackIndex === 'number'
      ? renderer.defaultAudioTrackIndex
      : 0;
  return (
    languageOfAudioEntry(renderer.audioTracks[index]) ??
    languageOfAudioEntry(renderer.audioTracks.find(isDefaultAudioEntry))
  );
}

function languageOfAudioEntry(entry: unknown): string | null {
  if (!isRecord(entry)) return null;
  const id = typeof entry.audioTrackId === 'string' ? entry.audioTrackId : '';
  return languageFromAudioTrackId(id);
}

function isDefaultAudioEntry(value: unknown): boolean {
  return isRecord(value) && value.hasDefaultTrack === true;
}

function languageFromAsrCaption(
  response: Record<string, unknown>,
): string | null {
  const asr = parseCaptionTracks(response).find((track) => isAsrTrack(track));
  const code = asr ? trackLanguageCode(asr) : '';
  return code || null;
}

function languageFromMicroformat(
  response: Record<string, unknown>,
): string | null {
  const microformat = response.microformat;
  if (!isRecord(microformat)) return null;
  const renderer = microformat.playerMicroformatRenderer;
  if (!isRecord(renderer)) return null;
  return firstLanguage(renderer);
}

function languageFromVideoDetails(
  response: Record<string, unknown>,
): string | null {
  const details = response.videoDetails;
  if (!isRecord(details)) return null;
  return firstLanguage(details);
}

function firstLanguage(record: Record<string, unknown>): string | null {
  for (const key of ['audioLanguage', 'language']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}
