/** Separates sentences inside one provider request. */
export const BATCH_DELIMITER = '\n<|s|>\n';

export const SENTENCE_BATCH = 8;

export function packDelimited(texts: readonly string[]): string {
  return texts.join(BATCH_DELIMITER);
}

/** Null when the provider dropped or rewrote the separators. */
export function unpackDelimited(
  translated: string,
  count: number,
): string[] | null {
  const parts = translated
    .split(/<\s*\|\s*s\s*\|\s*>/i)
    .map((part) => part.trim());
  return alignList(count, parts);
}

export function alignList(
  count: number,
  parts: readonly string[],
): string[] | null {
  if (parts.length !== count) return null;
  const cleaned = parts.map((part) => part.trim());
  if (cleaned.some((part) => part.length === 0)) return null;
  return cleaned;
}

/** Models return a JSON array of the same length, in the same order. */
export function unpackJsonList(raw: string, count: number): string[] | null {
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(raw.slice(start, end + 1));
    if (!Array.isArray(parsed)) return null;
    if (!parsed.every((item) => typeof item === 'string')) return null;
    return alignList(count, parsed as string[]);
  } catch {
    return null;
  }
}

export function packJsonList(texts: readonly string[]): string {
  return JSON.stringify(texts);
}
