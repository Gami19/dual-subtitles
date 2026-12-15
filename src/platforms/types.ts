import type { Cue, TimedWord } from '../core/types';

export type CaptionFailureReason =
  | 'not-ready'
  | 'no-captions'
  | 'no-track'
  | 'fetch-failed'
  | 'target-language'
  | 'audio-target'
  | 'unsupported-language';

export type CaptionLoadResult =
  | {
      ok: true;
      cues: Cue[];
      languageCode: string;
      trackKind: string | null;
      /** Present for auto-generated tracks so punctuation can be mapped back. */
      timedWords?: TimedWord[];
      /** Shown with the cues when the requested language was missing. */
      notice?: string;
    }
  | { ok: false; reason: CaptionFailureReason; message: string };

/**
 * A video site adapter. Netflix and other players can implement this later
 * without changing the overlay, translation, or word-list code.
 */
export interface Platform {
  id: string;
  matches(url: URL): boolean;
  getVideoId(url: URL): string | null;
  watchNavigation(onChange: () => void): () => void;
  ensurePageStyle(): void;
  hideNativeSubtitles(hide: boolean): void;
  isAdPlaying(): boolean;
  getVideoElement(): HTMLVideoElement | null;
  getContainer(): HTMLElement | null;
  loadCaptions(
    videoId: string,
    sourceLang: string,
    targetLang: string,
  ): Promise<CaptionLoadResult>;
}
