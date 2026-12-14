export interface Cue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
}

/** A caption track advertised by a video player (YouTube timedtext, later Netflix, etc.). */
export interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  /** "asr" marks auto-generated tracks. Manual tracks omit this. */
  kind?: string;
  /** YouTube track id, for example ".en" or "a.en" for auto-generated English. */
  vssId?: string;
  name?: string;
}

export type TranslationEngineId = 'google' | 'deepl' | 'openai';

export type TranslateMode = 'sentence' | 'word';

export interface Settings {
  enabled: boolean;
  /** Caption language code, or "auto" to pick a track from the video. */
  sourceLang: string;
  targetLang: string;
  fontSize: number;
  engine: TranslationEngineId;
  deeplApiKey: string;
  openaiApiKey: string;
  openaiModel: string;
}

export interface PublicSettings {
  enabled: boolean;
  sourceLang: string;
  targetLang: string;
  fontSize: number;
  engine: TranslationEngineId;
}

export interface SavedWord {
  id: string;
  word: string;
  meaning: string;
  sentence: string;
  sentenceTranslation: string;
  videoId: string;
  videoUrl: string;
  timestampSec: number;
  createdAt: number;
  sourceLang: string;
  targetLang: string;
}

export interface Token {
  text: string;
  isWord: boolean;
}

export interface TranslationRequest {
  text: string;
  sourceLang: string;
  targetLang: string;
  mode: TranslateMode;
  context?: string;
}
