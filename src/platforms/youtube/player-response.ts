import { isRecord } from '../../core/guard';
import type { CaptionTrack } from '../../core/types';

/** Read captionTracks out of a YouTube player response object. */
export function parseCaptionTracks(response: unknown): CaptionTrack[] {
  if (!isRecord(response) || !isRecord(response.captions)) return [];
  const list = readTrackList(response.captions);
  const tracks: CaptionTrack[] = [];
  for (const item of list) {
    if (!isRecord(item)) continue;
    if (typeof item.baseUrl !== 'string') continue;
    const languageCode =
      typeof item.languageCode === 'string' ? item.languageCode : '';
    const vssId = typeof item.vssId === 'string' ? item.vssId : '';
    if (!languageCode && !vssId) continue;
    const track: CaptionTrack = {
      baseUrl: item.baseUrl,
      languageCode,
    };
    if (typeof item.vssId === 'string' && item.vssId.trim())
      track.vssId = item.vssId;
    if (!track.languageCode && track.vssId) {
      const fromVss = track.vssId.replace(/^a\./, '').replace(/^\./, '');
      if (fromVss) track.languageCode = fromVss;
    }
    if (typeof item.kind === 'string') track.kind = item.kind;
    else if (track.vssId?.startsWith('a.')) track.kind = 'asr';
    if (!track.languageCode) continue;
    const name = trackName(item.name);
    if (name) track.name = name;
    tracks.push(track);
  }
  return tracks;
}

function readTrackList(captions: Record<string, unknown>): unknown[] {
  const renderer = captions.playerCaptionsTracklistRenderer;
  if (isRecord(renderer) && Array.isArray(renderer.captionTracks))
    return renderer.captionTracks;
  if (Array.isArray(captions.captionTracks)) return captions.captionTracks;
  return [];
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
