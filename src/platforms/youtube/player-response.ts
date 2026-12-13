import { isRecord } from '../../core/guard';
import type { CaptionTrack } from '../../core/types';

/** Read captionTracks out of a YouTube player response object. */
export function parseCaptionTracks(response: unknown): CaptionTrack[] {
  if (!isRecord(response) || !isRecord(response.captions)) return [];
  const renderer = response.captions.playerCaptionsTracklistRenderer;
  if (!isRecord(renderer) || !Array.isArray(renderer.captionTracks)) return [];

  const tracks: CaptionTrack[] = [];
  for (const item of renderer.captionTracks) {
    if (!isRecord(item)) continue;
    if (
      typeof item.baseUrl !== 'string' ||
      typeof item.languageCode !== 'string'
    )
      continue;
    const track: CaptionTrack = {
      baseUrl: item.baseUrl,
      languageCode: item.languageCode,
    };
    if (typeof item.kind === 'string') track.kind = item.kind;
    const name = trackName(item.name);
    if (name) track.name = name;
    tracks.push(track);
  }
  return tracks;
}

function trackName(name: unknown): string | undefined {
  if (!isRecord(name)) return undefined;
  if (typeof name.simpleText === 'string' && name.simpleText.trim())
    return name.simpleText;
  if (!Array.isArray(name.runs)) return undefined;
  const text = name.runs
    .map((run) =>
      isRecord(run) && typeof run.text === 'string' ? run.text : '',
    )
    .join('')
    .trim();
  return text || undefined;
}
