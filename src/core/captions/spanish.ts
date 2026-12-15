const LATAM_PRIMARY = new Set(['es-419', 'es-mx', 'es-us']);

const LATAM_OTHER = new Set([
  'es-ar',
  'es-bo',
  'es-cl',
  'es-co',
  'es-cr',
  'es-cu',
  'es-do',
  'es-ec',
  'es-gt',
  'es-hn',
  'es-la',
  'es-ni',
  'es-pa',
  'es-pe',
  'es-pr',
  'es-py',
  'es-sv',
  'es-uy',
  'es-ve',
]);

export type SpanishSelection = 'es' | 'es-es' | 'es-419';

export function isSpanishCode(code: string): boolean {
  const value = code.toLowerCase();
  return value === 'es' || value.startsWith('es-');
}

export function isLatamCode(code: string): boolean {
  const value = code.toLowerCase();
  return LATAM_PRIMARY.has(value) || LATAM_OTHER.has(value);
}

/** es is any Spanish. es-ES is Spain. es-419 and the Latin American codes share a group. */
export function spanishCodesMatch(trackCode: string, wanted: string): boolean {
  const track = trackCode.toLowerCase();
  const want = wanted.toLowerCase();
  if (!isSpanishCode(track) || !isSpanishCode(want)) return false;
  if (track === want || track === 'es' || want === 'es') return true;
  const left = spanishGroup(track);
  const right = spanishGroup(want);
  return left !== 'other' && left === right;
}

/**
 * Lower ranks are a better match.
 * Spain: es-ES, then any other es-*, then plain es.
 * Latin America: es-419, then es-MX, then es-US, then other Latin American codes,
 * then any other es-*, then plain es.
 * Plain es matches every Spanish track equally.
 */
export function spanishRank(
  trackCode: string,
  wanted: SpanishSelection,
): number | null {
  const value = trackCode.toLowerCase();
  if (!isSpanishCode(value)) return null;
  if (wanted === 'es') return 0;
  if (wanted === 'es-es') {
    if (value === 'es-es') return 0;
    if (value !== 'es') return 1;
    return 2;
  }
  if (value === 'es-419') return 0;
  if (value === 'es-mx') return 1;
  if (value === 'es-us') return 2;
  if (LATAM_OTHER.has(value)) return 3;
  if (value !== 'es') return 4;
  return 5;
}

export function spanishSelection(code: string): SpanishSelection | null {
  const value = code.toLowerCase();
  if (value === 'es') return 'es';
  if (value === 'es-es') return 'es-es';
  if (value === 'es-419' || isLatamCode(value)) return 'es-419';
  return null;
}

function spanishGroup(code: string): 'spain' | 'latam' | 'other' {
  if (code === 'es-es') return 'spain';
  if (isLatamCode(code)) return 'latam';
  return 'other';
}
