export interface GoogleDictionaryEntry {
  pos: string;
  terms: string[];
}

export interface GoogleTranslateParse {
  text: string;
  dictionary: GoogleDictionaryEntry[];
}

export function parseGoogleTranslate(data: unknown): GoogleTranslateParse {
  if (!Array.isArray(data)) throw new Error('Google翻訳の応答を解釈できません');

  const chunks = data[0];
  let text = '';
  if (Array.isArray(chunks)) {
    text = chunks
      .map((chunk) =>
        Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : '',
      )
      .join('')
      .trim();
  }

  const dictionary: GoogleDictionaryEntry[] = [];
  const dict = data[1];
  if (Array.isArray(dict)) {
    for (const entry of dict) {
      if (!Array.isArray(entry)) continue;
      const pos = typeof entry[0] === 'string' ? entry[0] : '';
      const terms = Array.isArray(entry[1])
        ? entry[1]
            .filter(
              (term): term is string =>
                typeof term === 'string' && term.trim().length > 0,
            )
            .slice(0, 3)
        : [];
      if (terms.length === 0) continue;
      dictionary.push({ pos, terms });
    }
  }

  return { text, dictionary };
}

const POS_JA: Record<string, string> = {
  noun: '名詞',
  verb: '動詞',
  adjective: '形容詞',
  adverb: '副詞',
  pronoun: '代名詞',
  preposition: '前置詞',
  conjunction: '接続詞',
  interjection: '間投詞',
  article: '冠詞',
  numeral: '数詞',
  determiner: '限定詞',
  particle: '助詞',
  exclamation: '感嘆詞',
};

export function formatDictionary(
  entries: readonly GoogleDictionaryEntry[],
): string {
  return entries
    .map((entry) => {
      const terms = entry.terms.join('、');
      if (!entry.pos) return terms;
      const pos = POS_JA[entry.pos.toLowerCase()] ?? entry.pos;
      return `${pos}: ${terms}`;
    })
    .join('\n');
}

/** Prefer the direct translation when the dictionary list does not already contain it. */
export function formatWordMeaning(parsed: GoogleTranslateParse): string {
  const dictionary = formatDictionary(parsed.dictionary);
  if (!dictionary) return parsed.text;
  if (!parsed.text || dictionary.includes(parsed.text)) return dictionary;
  return `${parsed.text}\n${dictionary}`;
}
