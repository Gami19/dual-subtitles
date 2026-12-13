import type { CaptionTrack } from '../types';

/** Compare track language codes, including zh-CN / zh-Hans and en / en-US. */
export function languageMatches(trackCode: string, wanted: string): boolean {
  if (trackCode.toLowerCase() === wanted.toLowerCase()) return true;
  return canonicalLang(trackCode) === canonicalLang(wanted);
}

export function canonicalLang(code: string): string {
  const value = code.toLowerCase();
  if (
    value === 'zh' ||
    value === 'zh-cn' ||
    value === 'zh-hans' ||
    value === 'zh-sg'
  )
    return 'zh-hans';
  if (
    value === 'zh-tw' ||
    value === 'zh-hk' ||
    value === 'zh-hant' ||
    value === 'zh-mo'
  )
    return 'zh-hant';
  const [base] = value.split('-');
  return base || value;
}

/**
 * Pick a caption track.
 * An explicit source language never falls back to a different language.
 * "auto" prefers a manual track in a language other than the translation target.
 */
export function selectCaptionTrack(
  tracks: readonly CaptionTrack[],
  sourceLang: string,
  targetLang = 'ja',
): CaptionTrack | null {
  if (tracks.length === 0) return null;

  if (sourceLang.toLowerCase() !== 'auto') {
    const matches = tracks.filter((track) =>
      languageMatches(track.languageCode, sourceLang),
    );
    return preferManual(matches);
  }

  const foreign = tracks.filter(
    (track) => !languageMatches(track.languageCode, targetLang),
  );
  const pool = foreign.length > 0 ? foreign : tracks;
  return preferManual(pool);
}

function preferManual(tracks: readonly CaptionTrack[]): CaptionTrack | null {
  if (tracks.length === 0) return null;
  return tracks.find((track) => track.kind !== 'asr') ?? tracks[0] ?? null;
}
