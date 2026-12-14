import { parseTranscript } from '../../core/captions/parse';
import { languageMatches } from '../../core/captions/select-track';
import type { CaptionTrack } from '../../core/types';

export interface TimedTextInfo {
  videoId: string | null;
  languageCode: string | null;
  translationLang: string | null;
  kind: string | null;
  hasPot: boolean;
}

export interface TimedTextHit extends TimedTextInfo {
  url: string;
  body: string;
  capturedAt: number;
}

const TIMEDTEXT_PATH = '/api/timedtext';

/** True for the player's caption endpoint, not other YouTube APIs. */
export function isYouTubeTimedTextUrl(url: string): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;
  const host = parsed.hostname.toLowerCase();
  const youtubeHost =
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com');
  return youtubeHost && parsed.pathname === TIMEDTEXT_PATH;
}

export function inspectTimedTextUrl(url: string): TimedTextInfo | null {
  if (!isYouTubeTimedTextUrl(url)) return null;
  const parsed = parseUrl(url);
  if (!parsed) return null;
  const kind = parsed.searchParams.get('kind');
  const pot = parsed.searchParams.get('pot');
  return {
    videoId: emptyToNull(parsed.searchParams.get('v')),
    languageCode: emptyToNull(parsed.searchParams.get('lang')),
    translationLang: emptyToNull(parsed.searchParams.get('tlang')),
    kind: emptyToNull(kind),
    hasPot: Boolean(pot?.trim()),
  };
}

export function summarizeTimedText(url: string, body: string): string {
  const info = inspectTimedTextUrl(url);
  const cues = body.trim() ? parseTranscript(body).length : 0;
  return [
    `v=${info?.videoId ?? '?'}`,
    `lang=${info?.languageCode ?? '?'}`,
    `kind=${info?.kind ?? '-'}`,
    `tlang=${info?.translationLang ?? '-'}`,
    `pot=${info?.hasPot ? 'yes' : 'no'}`,
    `bytes=${body.length}`,
    `cues=${cues}`,
  ].join(' ');
}

/**
 * The object passed to player.setOption('captions', 'track', ...).
 * Auto-generated tracks must include kind=asr or the player loads a different track.
 */
export function toPlayerTrackOption(
  track: CaptionTrack,
): Record<string, string> {
  const option: Record<string, string> = { languageCode: track.languageCode };
  if (track.kind) option.kind = track.kind;
  if (track.vssId) option.vssId = track.vssId;
  return option;
}

/** Remembers caption bodies the player itself downloaded. */
export class TimedTextCache {
  private readonly hits: TimedTextHit[] = [];

  constructor(
    private readonly limit = 16,
    private readonly now: () => number = Date.now,
  ) {}

  add(url: string, body: string): TimedTextHit | null {
    const info = inspectTimedTextUrl(url);
    if (!info?.videoId || !info.languageCode) return null;
    if (!body.trim()) return null;
    const hit: TimedTextHit = {
      ...info,
      url,
      body,
      capturedAt: this.now(),
    };
    this.hits.push(hit);
    if (this.hits.length > this.limit) {
      this.hits.splice(0, this.hits.length - this.limit);
    }
    return hit;
  }

  /**
   * Latest source-language body for this video.
   * Translated (`tlang`) responses are ignored so we do not treat YouTube's
   * own translation as the original line. Kind is preferred when we know it.
   */
  find(
    videoId: string,
    languageCode: string,
    kind?: string,
  ): TimedTextHit | null {
    const candidates = this.hits.filter(
      (hit) =>
        hit.videoId === videoId &&
        !hit.translationLang &&
        Boolean(hit.languageCode) &&
        languageMatches(hit.languageCode ?? '', languageCode),
    );
    if (candidates.length === 0) return null;
    const wantAsr = kind === 'asr';
    const strict = candidates.filter((hit) => (hit.kind === 'asr') === wantAsr);
    const pool = strict.length > 0 ? strict : candidates;
    return pool.at(-1) ?? null;
  }
}

function parseUrl(url: string): URL | null {
  try {
    return new URL(url, 'https://www.youtube.com');
  } catch {
    return null;
  }
}

function emptyToNull(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
