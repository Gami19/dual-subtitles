/** User-facing copy. Japanese is the default locale for this MVP. */
export const ja = {
  extensionName: '双字幕',
  popupLede: 'YouTubeの二か国語字幕',
  toggleSubtitles: '字幕を表示',
  openSettings: '設定',
  wordList: '単語帳',
  wordCount: (count: number) => `${count}語`,
  emptyWords:
    '保存した単語はここに表示されます。再生中の字幕で単語をクリックし、「単語帳に保存」を押してください。',
  deleteWord: '削除',
  jumpToWord: 'この位置から再生',
  engineGoogle: 'Google翻訳',
  engineDeepL: 'DeepL',
  engineOpenAI: 'OpenAI',
  optionsTitle: '双字幕の設定',
  optionsLede:
    '字幕の言語、文字サイズ、翻訳エンジンを選びます。APIキーはこのブラウザだけに保存されます。',
  sectionDisplay: '表示',
  enabled: '拡張機能を有効にする',
  sourceLang: '字幕の言語',
  targetLang: '翻訳先',
  fontSize: '文字サイズ',
  sectionEngine: '翻訳',
  engineLegend: '翻訳エンジン',
  googleHint:
    'APIキー不要。字幕のテキストは Google の翻訳エンドポイントへ送信されます。',
  deeplKey: 'DeepL APIキー',
  openaiKey: 'OpenAI APIキー',
  openaiModel: 'OpenAI モデル',
  keyHint:
    'キーは chrome.storage.local に保存され、拡張機能のサービスワーカーからだけ読みます。',
  punctuateAsr: '自動字幕を句読点で整える',
  punctuateAsrHint:
    '初期状態はオフです。オンにすると、選んだエンジンが句読点と文の切れ目を補い、各単語の時刻へ戻します。失敗したときや使えるエンジンが無いときは、無音区切りのままです。',
  punctuationProvider: '句読点のエンジン',
  punctuationAuto:
    '自動は、Chrome 内蔵 AI が利用できるときそれを使い、無ければ Gemini、OpenAI、OpenAI 互換の順に試します。',
  geminiKey: 'Gemini APIキー',
  geminiModel: 'Gemini モデル',
  compatibleBaseUrl: '互換 API のベース URL',
  compatibleModel: '互換 API のモデル',
  compatibleKey: '互換 API のキー（空でも可）',
  compatiblePermission: 'この接続を許可',
  chromeAiDownload: 'モデルをダウンロード',
  punctuateTest: 'テスト',
  chromeAiAvailable: 'Chrome 内蔵 AI は利用できます',
  chromeAiDownloadable: 'モデルのダウンロードが必要です',
  chromeAiDownloading: 'モデルをダウンロードしています',
  chromeAiUnavailable: 'この端末では Chrome 内蔵 AI を使えません',
  chromeAiMissing:
    'この Chrome では内蔵 AI を使えません（拡張機能向け Prompt API は Chrome 138 以降）',
  missingKey: 'このエンジンを使うにはAPIキーが必要です。',
  saveSettings: '設定を保存',
  savedSettings: '保存しました',
  sectionWords: '単語帳',
  clearWords: '単語をすべて削除',
  confirmClearWords: '保存した単語をすべて削除しますか？',
  privacyNote:
    '翻訳する文は、選んだサービス（Google翻訳・DeepL・OpenAI）へ送信されます。この拡張機能専用のサーバーはありません。',
  loadingCaptions: '字幕を読み込んでいます…',
  noCaptions: 'この動画には字幕がありません',
  noTrack: '選択した言語の字幕が見つかりません',
  captionsFailed: '字幕を取得できませんでした',
  captionsEmpty:
    '字幕の応答が空でした。ページのコンソールで [dualsubs] を確認してください',
  captionsUnparsed:
    '字幕データを解釈できませんでした。ページのコンソールで [dualsubs] を確認してください',
  adPlaying: '広告のあとで字幕を読み込みます',
  captionsNotReady: '字幕の準備ができていません',
  translating: '翻訳中…',
  translateFailed: '翻訳に失敗しました',
  paused: '動画を一時停止しました',
  meaning: '意味',
  sentence: '文',
  sentenceTranslation: '文の訳',
  lookingUp: '調べています…',
  saveWord: '単語帳に保存',
  wordSaved: '保存しました',
  resume: '再生',
  close: '閉じる',
  unavailableEngine: '選択した翻訳エンジンを利用できません',
} as const;

export const LANGUAGE_OPTIONS = [
  { code: 'auto', label: '動画に合わせる（手動字幕を優先）' },
  { code: 'en', label: '英語' },
  { code: 'ja', label: '日本語' },
  { code: 'zh-Hans', label: '中国語（簡体）' },
  { code: 'zh-Hant', label: '中国語（繁体）' },
  { code: 'ko', label: '韓国語' },
  { code: 'es', label: 'スペイン語（すべての地域）' },
  { code: 'es-ES', label: 'スペイン語（スペイン）' },
  { code: 'es-419', label: 'スペイン語（中南米）' },
  { code: 'fr', label: 'フランス語' },
  { code: 'de', label: 'ドイツ語' },
  { code: 'pt', label: 'ポルトガル語' },
  { code: 'it', label: 'イタリア語' },
  { code: 'ru', label: 'ロシア語' },
  { code: 'vi', label: 'ベトナム語' },
  { code: 'id', label: 'インドネシア語' },
  { code: 'th', label: 'タイ語' },
  { code: 'ar', label: 'アラビア語' },
] as const;

export function languageLabel(code: string): string {
  const exact = LANGUAGE_OPTIONS.find(
    (item) => item.code.toLowerCase() === code.toLowerCase(),
  );
  if (exact) return exact.label;
  const value = code.toLowerCase();
  if (value === 'es-mx' || value === 'es-us' || value.startsWith('es-')) {
    if (value === 'es-es') return 'スペイン語（スペイン）';
    return 'スペイン語（中南米）';
  }
  const base = value.split('-')[0] ?? code;
  return LANGUAGE_OPTIONS.find((item) => item.code === base)?.label ?? code;
}

export function engineLabel(engine: string): string {
  if (engine === 'deepl') return ja.engineDeepL;
  if (engine === 'openai') return ja.engineOpenAI;
  return ja.engineGoogle;
}
