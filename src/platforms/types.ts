import type { Cue } from '../core/types';

export type CaptionFailureReason =
  'not-ready' | 'no-captions' | 'no-track' | 'fetch-failed';

export type CaptionLoadResult =
  | { ok: true; cues: Cue[]; languageCode: string; trackKind: string | null }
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
