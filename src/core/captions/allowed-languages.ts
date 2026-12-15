/**
 * Spoken caption languages this extension will show.
 * Add a base code here (for example "fr") to allow that language later.
 */
export const ALLOWED_SOURCE_LANGUAGES = ['en', 'es'] as const;

export type AllowedSourceLanguage = (typeof ALLOWED_SOURCE_LANGUAGES)[number];

/** en, en-US, en-orig, es, es-ES, es-419, and es-MX are allowed. ko and ja are not. */
export function isAllowedSourceLanguage(code: string): boolean {
  const value = code
    .trim()
    .toLowerCase()
    .replace(/^a\./, '')
    .replace(/^\./, '');
  const base = value.split('-')[0] ?? value;
  return (ALLOWED_SOURCE_LANGUAGES as readonly string[]).includes(base);
}
