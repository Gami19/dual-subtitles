import { languageLabel } from '../../i18n/ja';
import type { CaptionTrack } from '../types';
import { isAllowedSourceLanguage } from './allowed-languages';
import {
  isSpanishCode,
  spanishCodesMatch,
  spanishRank,
  spanishSelection,
} from './spanish';

export interface CaptionTrackChoice {
  track: CaptionTrack;
  /** True when the requested source language is not on the video. */
  fallback: boolean;
  availableLanguageCodes: string[];
}

/** Compare track language codes, including zh-CN / zh-Hans and en / en-US / en-orig. */
export function languageMatches(trackCode: string, wanted: string): boolean {
  if (!trackCode || !wanted) return false;
  if (trackCode.toLowerCase() === wanted.toLowerCase()) return true;
  if (isSpanishCode(trackCode) || isSpanishCode(wanted)) {
    return spanishCodesMatch(trackCode, wanted);
  }
  return canonicalLang(trackCode) === canonicalLang(wanted);
}

export function canonicalLang(code: string): string {
  const value = code.toLowerCase();
  if (
    value === 'zh' ||
    value === 'zh-cn' ||
    value === 'zh-hans' ||
    value === 'zh-sg'
  ) {
    return 'zh-hans';
  }
  if (
    value === 'zh-tw' ||
    value === 'zh-hk' ||
    value === 'zh-hant' ||
    value === 'zh-mo'
  ) {
    return 'zh-hant';
  }
  const [base] = value.split('-');
  return base || value;
}

/** YouTube marks auto-captions with kind "asr" or a vssId such as "a.en". */
export function isAsrTrack(track: CaptionTrack): boolean {
  return track.kind === 'asr' || Boolean(track.vssId?.startsWith('a.'));
}

/** ".en", "a.en", and "a.en-US" all mean English. */
export function languageFromVssId(vssId: string | undefined): string {
  if (!vssId) return '';
  return vssId.replace(/^a\./, '').replace(/^\./, '');
}

export function trackLanguageCode(track: CaptionTrack): string {
  return track.languageCode || languageFromVssId(track.vssId);
}

/** The track we would display is already the translation language, so captions stay hidden. */
export function shownTrackIsTargetLanguage(
  track: CaptionTrack,
  targetLang: string,
): boolean {
  return trackMatchesLanguage(track, targetLang);
}

export function trackMatchesLanguage(
  track: CaptionTrack,
  wanted: string,
): boolean {
  return (
    languageMatches(track.languageCode, wanted) ||
    languageMatches(languageFromVssId(track.vssId), wanted)
  );
}

/**
 * Pick a caption track in English or Spanish only.
 * Manual tracks win over auto-generated ones. Regional codes match their base language.
 * If the requested language is missing, use the other allowed language and mark fallback.
 * Korean, Japanese, and other languages are not shown.
 * YouTube's tlang translation is not used: it would replace the spoken words.
 */
export function selectCaptionTrack(
  tracks: readonly CaptionTrack[],
  sourceLang: string,
  targetLang = 'ja',
): CaptionTrackChoice | null {
  if (tracks.length === 0) return null;
  const availableLanguageCodes = uniqueLanguageCodes(tracks);
  const allowed = tracks.filter((track) =>
    isAllowedSourceLanguage(trackLanguageCode(track)),
  );
  if (allowed.length === 0) return null;

  const spanish = spanishSelection(sourceLang);
  if (spanish) {
    const picked = preferSpanish(allowed, spanish);
    if (picked) {
      return { track: picked, fallback: false, availableLanguageCodes };
    }
  } else if (
    sourceLang.toLowerCase() !== 'auto' &&
    isAllowedSourceLanguage(sourceLang)
  ) {
    const matches = allowed.filter((track) =>
      trackMatchesLanguage(track, sourceLang),
    );
    const picked = preferManual(matches);
    if (picked) {
      return { track: picked, fallback: false, availableLanguageCodes };
    }
  }

  const fallback = preferOriginal(allowed, targetLang);
  if (!fallback) return null;
  const usedRequested =
    sourceLang.toLowerCase() === 'auto' ||
    trackMatchesLanguage(fallback, sourceLang);
  return {
    track: fallback,
    fallback: !usedRequested,
    availableLanguageCodes,
  };
}

export function fallbackNotice(
  requested: string,
  choice: CaptionTrackChoice,
): string {
  const available = choice.availableLanguageCodes
    .map((code) => languageLabel(code))
    .join('、');
  const used = languageLabel(trackLanguageCode(choice.track));
  return `${languageLabel(requested)}の字幕がないため、${used}の字幕を表示しています（利用可能: ${available}）`;
}

function preferOriginal(
  tracks: readonly CaptionTrack[],
  targetLang: string,
): CaptionTrack | null {
  const manual = tracks.filter((track) => !isAsrTrack(track));
  const asr = tracks.filter((track) => isAsrTrack(track));
  const foreign = (list: readonly CaptionTrack[]) =>
    list.filter(
      (track) => !languageMatches(trackLanguageCode(track), targetLang),
    );
  return (
    foreign(manual)[0] ??
    manual[0] ??
    foreign(asr)[0] ??
    asr[0] ??
    tracks[0] ??
    null
  );
}

function preferSpanish(
  tracks: readonly CaptionTrack[],
  wanted: NonNullable<ReturnType<typeof spanishSelection>>,
): CaptionTrack | null {
  const ranked = tracks
    .map((track) => ({
      track,
      rank: spanishRank(trackLanguageCode(track), wanted),
    }))
    .filter(
      (item): item is { track: CaptionTrack; rank: number } =>
        item.rank !== null,
    );
  ranked.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return Number(isAsrTrack(a.track)) - Number(isAsrTrack(b.track));
  });
  return ranked[0]?.track ?? null;
}

function preferManual(tracks: readonly CaptionTrack[]): CaptionTrack | null {
  if (tracks.length === 0) return null;
  return tracks.find((track) => !isAsrTrack(track)) ?? tracks[0] ?? null;
}

function uniqueLanguageCodes(tracks: readonly CaptionTrack[]): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const track of tracks) {
    const code = trackLanguageCode(track);
    const key = isSpanishCode(code) ? code.toLowerCase() : canonicalLang(code);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    codes.push(code);
  }
  return codes;
}
