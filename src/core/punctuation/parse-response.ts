/** Normalize a model reply before it is aligned back onto timed words. */
export function parseModelPunctuation(raw: string): string {
  let text = raw.trim();
  text = text
    .replace(/^```(?:\w+)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ['「', '」'],
    ["'", "'"],
  ];
  for (const [open, close] of pairs) {
    if (
      text.startsWith(open) &&
      text.endsWith(close) &&
      text.length > open.length + close.length
    ) {
      text = text.slice(open.length, -close.length).trim();
    }
  }
  return text;
}
