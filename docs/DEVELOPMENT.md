# 開発者向け

一般の使い方は [README](../README.md) を見てください。ここにはビルド、テスト、版の上げ方、中の仕組みをまとめます。

## 必要環境

- Node.js 20 以上
- Chrome 111 以上（コンテンツスクリプトの MAIN world を使います）

## ビルド

```bash
npm install
npm run build
```

`npm run build` が型チェックとバンドルを行い、読み込み用のファイルを `dist/` に出力します。開発中は `npm run dev` で監視ビルドできます。

確認用のコマンド:

```bash
npm test
npm run lint
```

## 配布用 zip

```bash
npm run package
```

`dist/` をビルドし、中身と `LICENSE` を `dual-subtitles-v<version>.zip` にまとめます。`manifest.json` が zip の直下に来るので、展開したフォルダをそのまま Chrome に読み込めます。zip 自体はリポジトリにコミットしません。

## アーキテクチャ

プラットフォームに依存する部分と、字幕・翻訳・単語帳の中核を分けています。

```mermaid
flowchart LR
  subgraph page [youtube.com]
    Main["MAIN world<br/>字幕トラックの取得"]
    Isolated["ISOLATED content<br/>オーバーレイと同期"]
  end
  SW["Service Worker<br/>翻訳とキャッシュ"]
  Store[("chrome.storage.local")]
  Main -->|"postMessage で字幕"| Isolated
  Isolated -->|"runtime.sendMessage"| SW
  SW --> Google["Google 翻訳"]
  SW --> DeepL
  SW --> OpenAI
  SW --> Store
  Popup["ポップアップ"] --> Store
  Options["設定ページ"] --> Store
```

| 場所                                        | 役割                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------------- |
| `src/core/captions`                         | json3 / timedtext XML / srv3 の解析、再生時刻との同期、トラック選択、単語分割     |
| `src/core/captions/allowed-languages.ts`    | 表示してよい字幕言語。いまは `en` と `es`                                         |
| `src/core/translate`                        | キャッシュとバッチ翻訳。エンジンの違いをここで吸収する                            |
| `src/core/settings.ts`, `src/core/words.ts` | 設定の正規化と単語レコード                                                        |
| `src/background`                            | 翻訳 API を呼ぶサービスワーカー。API キーはここだけで読む                         |
| `src/platforms`                             | `Platform` インターフェース。現在の実装は `youtube/`                              |
| `src/platforms/youtube/main-world.iife.ts`  | プレイヤーの timedtext 応答を捕捉する。baseUrl 直取得は PO トークンが無く空になる |
| `src/content`                               | オーバーレイ、単語ポップアップ、再生時刻への追従                                  |
| `src/ui`                                    | ポップアップと設定ページ。単語一覧は共有                                          |
| `src/i18n/ja.ts`                            | 画面文言                                                                          |

YouTube は SPA なので、コンテンツスクリプトは `https://www.youtube.com/*` に入れ、`/watch` のときだけ字幕を出します。遷移は `yt-navigate-start` / `yt-navigate-finish` と URL の変化で検知し、動画が変わるたびにオーバーレイを作り直します。字幕本文は `captionTracks` の URL をそのまま取りにいくと、プレイヤーが付ける PO トークンが無く HTTP 200 の空本文になります。MAIN world で `fetch` と `XMLHttpRequest` を観察し、プレイヤーにその字幕トラックを読ませて、プレイヤー自身の `/api/timedtext` 応答を使います。

手動字幕が無い動画では自動生成（`asr`）を選びます。自動生成字幕は単語の時刻から文にまとめ直します。大文字で始まる文（英語の `What's`、スペイン語の `Hemos` など）や `¿` `¡` で区切ります。手動字幕はそのままです。指定した言語が無いときは、英語かスペイン語のうち残っている方を使います。案内はコンソールだけです。英語もスペイン語も無いときは `[dualsubs] no English/Spanish captions; skipped` と出します。

音声言語の優先順は、既定の音声トラック（`streamingData.adaptiveFormats` の `audioIsDefault`。id は `ja.4` や `en.4`）、字幕リストの `audioTracks` と `defaultAudioTrackIndex`、自動生成字幕の言語、microformat、`videoDetails` です。このうち先の三つだけを、字幕を取る前にスキップする根拠にします。音声が翻訳先と同じときは `[dualsubs] audio is in target language; skipped` です。表示しようとした字幕が翻訳先と同じときは `[dualsubs] captions are in target language; hidden` です。YouTube の自動翻訳（tlang）は使いません。

オーバーレイは、表示すると決まり最初のキューが揃うまで作りません。`yt-navigate-start` では前の動画の字幕をすぐ消します。広告の再生中は字幕を隠します。拡張機能を更新したあとの古いタブは `chrome.*` が失敗しても落ちず、コンソールに `[dualsubs] extension was updated; reload the tab` と出します。

字幕の同期は、開始時刻以上かつ終了時刻未満のキューを二分探索で探します。翻訳は字幕が揃った直後から先読みします。いまの文と、再生速度に応じた先 75 秒分を優先し、そのあと残りの動画をゆっくり訳します。文は最大 8 件を 1 回のリクエストにまとめ、区切りが崩れたときは 1 文ずつやり直します。同じ文はエンジンと言語の組でキャッシュします。句読点補正は最初の表示を待たせません。

## 自動字幕の句読点

設定の「自動字幕を句読点で整える」は初期状態でオフです。オンにしたときのエンジンは次のとおりです。どのエンジンも同じ指示で句読点だけを足し、結果はキャッシュします。

- **自動**: Chrome 内蔵 AI がダウンロード済みならそれを使い、無ければ Gemini のキー、OpenAI のキー、OpenAI 互換の設定の順に使います。
- **Chrome 内蔵 AI（Gemini Nano）**: API キーは不要です。拡張機能向けの Prompt API（`LanguageModel`）を使います。Chrome 138 以降では追加の権限もオリジン試用トークンも要りません。モデルが未ダウンロードのときは、設定ページの「モデルをダウンロード」を押します。状態は `chrome://on-device-internals` でも確認できます。ブラウザの「Gemini in Chrome」とは別物です。
- **Gemini API**: 初期モデルは `gemini-2.5-flash-lite` です。
- **OpenAI**: 翻訳設定と同じ API キーとモデルを使います。
- **OpenAI 互換**: ベース URL、モデル名、任意の API キーで `/chat/completions` を呼びます。保存または「この接続を許可」で、そのオリジンだけを実行時に許可します。

## テスト

`npm test` は Vitest で、字幕パーサ、再生同期、トラック選択、文の区切り、単語分割、設定の正規化、翻訳キャッシュ、Google 翻訳応答の解釈を検証します。ブラウザ上の YouTube 再生そのものは自動テストに含めていません。

## バージョン

版は `package.json` の `version` だけを更新します。`manifest.config.ts` がビルド時にその値を Chrome のマニフェストへ写します。読み込んだ版は設定ページのフッターに出ます。

- 不具合修正や説明の更新はパッチを上げる（`npm run release:patch`）
- 機能追加はマイナーを上げる（`npm run release:minor`）
- `CHANGELOG.md` に変更を書く
- コミットのあと、注釈付きタグ `v<version>` を打ち、`main` とタグを push する

`npm run release:patch` と `release:minor` は `npm version ... --no-git-tag-version` なので、コミットとタグは作りません。
