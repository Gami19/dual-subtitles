export interface Cue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
}

/** One recognized word with playback timing. Used to regroup auto-captions. */
export interface TimedWord {
  text: string;
  startMs: number;
  endMs: number;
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

/** Who adds punctuation to auto-generated captions. The feature stays off until punctuateAsr is true. */
export type PunctuationProviderId =
  'auto' | 'chrome-ai' | 'gemini' | 'openai' | 'openai-compatible';

export type TranslateMode = 'sentence' | 'word';

/** Which subtitle line is drawn first. */
export type CaptionOrder = 'source-first' | 'target-first';

export interface Settings {
  enabled: boolean;
  /** Caption language code, or "auto" to pick a track from the video. */
  sourceLang: string;
  targetLang: string;
  fontSize: number;
  translationFontSize: number;
  sentenceBreaks: boolean;
  maxWidth: number;
  backgroundOpacity: number;
  captionOrder: CaptionOrder;
  engine: TranslationEngineId;
  deeplApiKey: string;
  openaiApiKey: string;
  openaiModel: string;
  /** Off by default. When on, auto-captions can be punctuated by the selected provider. */
  punctuateAsr: boolean;
  punctuationProvider: PunctuationProviderId;
  geminiApiKey: string;
  geminiModel: string;
  compatibleBaseUrl: string;
  compatibleModel: string;
  compatibleApiKey: string;
}

export interface PublicSettings {
  enabled: boolean;
  sourceLang: string;
  targetLang: string;
  fontSize: number;
  translationFontSize: number;
  sentenceBreaks: boolean;
  maxWidth: number;
  backgroundOpacity: number;
  captionOrder: CaptionOrder;
  engine: TranslationEngineId;
  punctuateAsr: boolean;
  punctuationProvider: PunctuationProviderId;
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
