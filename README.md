# 双字幕

YouTube の既存字幕（手動・自動生成）を原文と翻訳の二段で再生位置に合わせて表示する、Manifest V3 の Chrome 拡張です。Trancy の YouTube 向け機能を学習用に絞った MVP で、画面の文言は日本語です。専用のバックエンドはありません。

## できること

- `youtube.com/watch` で、選んだ言語の字幕を取得し、原文と翻訳をプレイヤー上に重ねて表示します。表示中は YouTube 標準の字幕を隠します。動画をまたぐ SPA 遷移にも追従します。
- 原文の単語をクリックすると再生を止めて、その語の意味と文の訳をポップアップに出します。
- ポップアップから単語を文・動画 URL・タイムスタンプ付きで保存できます。ポップアップと設定ページで一覧し、削除したりその時刻から再生したりできます。
- 字幕は文の切れ目で分け、原文と訳文をそれぞれ文ごとに改行します。枠は内容の幅に合わせ、プレイヤーの約 80% を上限に中央へ置きます。設定で、文ごとの改行、最大幅、背景の透明度、原文と訳文の文字サイズ、原文が上か訳文が上かを変えられます。
- 字幕言語、翻訳先（初期値は日本語）、表示のオンオフ、文字サイズ、翻訳エンジンを設定できます。表示するのは英語とスペイン語だけです。スペイン語は「すべての地域」「スペイン」「中南米」から選べます。中南米は `es-419` を優先し、次に `es-MX` や `es-US`、そのほかの中南米のコード、最後にほかの `es` を使います。スペインは `es-ES` を優先します。どちらも手動字幕を自動生成より先に選びます。英語が無いときはスペイン語へ、スペイン語が無いときは英語へ移ります。その案内は画面には出さず、コンソールだけに残します。韓国語やフランス語、日本語だけの動画は字幕を出しません。音声言語が既定トラック、音声リスト、または自動生成字幕から分かって英語でもスペイン語でもないときも、字幕を取る前にやめます。翻訳先にスペイン語を選ぶと、Google は `es`、DeepL はスペインが `ES` で中南米が `ES-419`、OpenAI は地域名を指示に含めます。初期エンジンは API キー不要の Google 翻訳エンドポイントです。DeepL と OpenAI は、利用者が入力したキーを `chrome.storage.local` に保存して使います。同じ文の翻訳はキャッシュします。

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

## Chrome に読み込む

1. `npm run build` を実行する。
2. Chrome で `chrome://extensions` を開く。
3. 右上の「デベロッパー モード」をオンにする。
4. 「パッケージ化されていない拡張機能を読み込む」から、このリポジトリの `dist` フォルダを選ぶ。
5. すでに開いている YouTube のタブは再読み込みする。

字幕のある `https://www.youtube.com/watch?v=...` を開くと、プレイヤー下部に二段字幕が出ます。出ないときは、その動画に指定言語の字幕があるか、拡張機能のポップアップで「字幕を表示」がオンかを確認してください。失敗するとオーバーレイに理由が出ます。詳しくはそのタブの開発者ツールのコンソールで `[dualsubs]` を検索してください。

## 使い方

- 原文の単語をクリックすると動画が止まり、意味と文の訳が出ます。「単語帳に保存」で保存し、「再生」で再開します。
- ツールバーのアイコンから、表示のオンオフと保存した単語を確認できます。「この位置から再生」でその時刻の YouTube を開きます。
- 設定ページで言語・文字サイズ・エンジンを変えて「設定を保存」を押します。DeepL の無料枠キーは末尾が `:fx` で、その場合は `api-free.deepl.com` を使います。

翻訳するテキストは、選んだサービス（Google 翻訳、DeepL、OpenAI）へ送信されます。この拡張機能自身のサーバーは介在しません。API キーは拡張機能のローカルストレージにだけあり、ページのスクリプトへは渡しません。

## アーキテクチャ

プラットフォームに依存する部分と、字幕・翻訳・単語帳の中核を分けています。Netflix 対応やページ翻訳、文法解説は、下の境界面に実装を足す想定です。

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
| `src/core/translate`                        | キャッシュとバッチ翻訳。エンジンの違いをここで吸収する                            |
| `src/core/settings.ts`, `src/core/words.ts` | 設定の正規化と単語レコード                                                        |
| `src/background`                            | 翻訳 API を呼ぶサービスワーカー。API キーはここだけで読む                         |
| `src/platforms`                             | `Platform` インターフェース。現在の実装は `youtube/`                              |
| `src/platforms/youtube/main-world.iife.ts`  | プレイヤーの timedtext 応答を捕捉する。baseUrl 直取得は PO トークンが無く空になる |
| `src/content`                               | オーバーレイ、単語ポップアップ、再生時刻への追従                                  |
| `src/ui`                                    | ポップアップと設定ページ。単語一覧は共有                                          |
| `src/i18n/ja.ts`                            | 画面文言                                                                          |

YouTube は SPA なので、コンテンツスクリプトは `https://www.youtube.com/*` に入れ、`/watch` のときだけ字幕を出します。遷移は `yt-navigate-start` / `yt-navigate-finish` と URL の変化で検知し、動画が変わるたびにオーバーレイを作り直します。字幕本文は `captionTracks` の URL をそのまま取りにいくと、プレイヤーが付ける PO トークンが無く HTTP 200 の空本文になります。MAIN world で `fetch` と `XMLHttpRequest` を観察し、プレイヤーにその字幕トラックを読ませて、プレイヤー自身の `/api/timedtext` 応答を使います。手動字幕が無い動画では自動生成（`asr`）を選びます。自動生成字幕は単語の時刻から無音で文にまとめ直します。手動字幕はそのままです。指定した言語の字幕が無いときは、英語かスペイン語のうち残っている方を使います。画面上の案内は出さず、コンソールにだけ残します。英語もスペイン語も無いときは `[dualsubs] no English/Spanish captions; skipped` と出して字幕を出しません。音声の既定言語が翻訳先（初期値は日本語。`ja` と `ja-JP` は同じ）と同じ動画では、字幕の取得もオーバーレイも行いません。コンソールには `[dualsubs] audio is in target language; skipped` と出ます。判定の優先順は、既定の音声トラック（`streamingData.adaptiveFormats` の `audioIsDefault`。id は `ja.4` や `ja-JP.4`）、字幕リストの `audioTracks` と `defaultAudioTrackIndex`、自動生成字幕の言語（話している音声から作られる）、microformat の `audioLanguage` / `language`、`videoDetails` の同じフィールドです。既定の音声トラック、音声リスト、自動生成字幕のいずれかで音声が英語でもスペイン語でもないと分かったときは、字幕を取る前にやめます。microformat と videoDetails だけではやめません。音声言語が取れないときは、表示しようとした字幕が翻訳先と同じ場合だけ隠します（`[dualsubs] captions are in target language; hidden`）。オーバーレイは、表示すると決まり最初のキューが揃うまで作りません。`yt-navigate-start` では前の動画の字幕をすぐ消し、動画ごとに判定し直します。広告の再生中は字幕を隠し、広告が終わってからその動画を判定します。指定した言語がある動画は、翻訳先の字幕があってもそちらは使いません。YouTube の自動翻訳（tlang）は、話されている語を置き換えてしまうので使いません。句読点の補完は初期状態でオフです。オンにすると、選んだエンジンの結果を単語の時刻へ戻し、失敗したときは無音区切りのままにします。

字幕の同期は、開始時刻以上かつ終了時刻未満のキューを二分探索で探します。重なっている場合は開始が遅い方を優先します。YouTube の json3 では、`aAppend` のイベントを直前の行へ連結し、本文のないイベントでその行を閉じます。

翻訳は 24 行ずつ送り、再生位置に近い行から埋めます。キャッシュキーはエンジン、言語、文または単語と文脈です。失敗した結果はキャッシュしません。

## 自動字幕の句読点

設定の「自動字幕を句読点で整える」は初期状態でオフです。オンにしたときのエンジンは次のとおりです。どのエンジンも同じ指示で句読点だけを足し、結果はキャッシュします。短いチャンクに分けて送ります。Chrome 内蔵 AI は文脈が小さいので、自動と Chrome 内蔵 AI ではさらに短く分けます。

- **自動**: Chrome 内蔵 AI がダウンロード済みならそれを使い、無ければ Gemini のキー、OpenAI のキー、OpenAI 互換の設定の順に使います。どれも無ければ無音区切りのままです。
- **Chrome 内蔵 AI（Gemini Nano）**: API キーは不要です。拡張機能向けの Prompt API（`LanguageModel`）を使います。Chrome 138 以降では追加の権限もオリジン試用トークンも要りません。古い `aiLanguageModelOriginTrial` は入れません。モデルが未ダウンロードのときは、設定ページの「モデルをダウンロード」を押します。この操作はクリックが必要なので、サービスワーカーではなく設定ページから実行します。推論そのものは、モデルが利用できるときサービスワーカーから行います。状態は `available`（使える）、`downloadable` / `downloading`（ダウンロードが必要または進行中）、`unavailable`（この端末では不可）です。ダウンロード状況は `chrome://on-device-internals` でも確認できます。ブラウザの「Gemini in Chrome」（アシスタント機能）とは別物です。
- **Gemini API**: 設定に保存した自分の API キーで `generativelanguage.googleapis.com` を呼びます。初期モデルは `gemini-2.5-flash-lite` で、モデル名は変更できます。
- **OpenAI**: 翻訳設定と同じ API キーとモデルを使います。
- **OpenAI 互換**: ベース URL、モデル名、任意の API キーで `/chat/completions` を呼びます。OpenRouter、Groq、ローカルの Ollama（`http://localhost:11434/v1`）などに使えます。保存または「この接続を許可」で、そのオリジンだけを実行時に許可します。すべての URL を最初から許可することはしません。

「テスト」は短い英文を、そのとき選ばれるエンジンに通して結果を表示します。

## テスト

`npm test` は Vitest で、字幕パーサ、再生同期、トラック選択、単語分割、設定の正規化、翻訳キャッシュ、Google 翻訳応答の解釈、プレイヤー応答からのトラック抽出を検証します。ブラウザ上の YouTube 再生そのものは自動テストに含めていません。

## バージョン

版は `package.json` の `version` だけを更新します。`manifest.config.ts` がビルド時にその値を Chrome のマニフェストへ写します。Chrome が受け取れる版は、ピリオドで区切った整数です（例: `0.2.0`）。読み込んだ版は設定ページのフッターに出ます。

これ以降の方針:

- 不具合修正はパッチを上げる（`npm run release:patch`）
- 機能追加はマイナーを上げる（`npm run release:minor`）
- `CHANGELOG.md` に変更を書く
- コミットのあと、注釈付きタグ `v<version>` を打ち、`main` とタグを push する

```bash
npm run release:patch
# CHANGELOG.md を更新してコミット
git tag -a v0.2.1 -m "v0.2.1"
git push origin main
git push origin v0.2.1
```

`npm run release:patch` と `release:minor` は `npm version ... --no-git-tag-version` なので、コミットとタグは作りません。

## 今後足せるもの

- `src/platforms/` に Netflix などの `Platform` 実装を追加し、マニフェストの `content_scripts.matches` を広げる。
- `src/background/providers/` に翻訳エンジンを追加する。
- ウェブページ翻訳は、別のコンテンツスクリプトから同じ翻訳バッチを呼ぶ。
- 文法解説は、単語ポップアップから OpenAI へ追加のリクエストを出す。
