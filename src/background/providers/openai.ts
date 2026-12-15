import { parseModelPunctuation } from '../../core/punctuation/parse-response';
import { PUNCTUATION_SYSTEM_PROMPT } from '../../core/punctuation/prompt';
import { packJsonList, unpackJsonList } from '../../core/translate/align';
import { languageName } from '../../core/translate/languages';
import type { Settings, TranslationRequest } from '../../core/types';

interface OpenAIResponse {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string };
}

export async function translateWithOpenAI(
  request: TranslationRequest,
  settings: Settings,
): Promise<string> {
  const apiKey = settings.openaiApiKey.trim();
  if (!apiKey) throw new Error('OpenAIのAPIキーが未設定です');

  const system =
    request.mode === 'word'
      ? 'あなたは語学学習用の辞書です。文脈に合う訳語だけを1行で返してください。説明や引用符は不要です。'
      : 'あなたは字幕翻訳者です。自然な翻訳文だけを返してください。引用符や注釈は不要です。';

  const user =
    request.mode === 'word'
      ? `原語: ${languageName(request.sourceLang)}\n訳語の言語: ${languageName(request.targetLang)}\n単語: ${request.text}\n文: ${request.context ?? ''}`
      : `${languageName(request.sourceLang)}から${languageName(request.targetLang)}へ翻訳:\n${request.text}`;

  return complete(settings, system, user, 400);
}

/** One chat completion for several sentences, as a JSON array. */
export async function translateOpenAISentences(
  texts: readonly string[],
  sourceLang: string,
  targetLang: string,
  settings: Settings,
): Promise<string[] | null> {
  if (texts.length === 0) return [];
  const system = [
    'You translate subtitles.',
    `Source language: ${languageName(sourceLang)}.`,
    `Target language: ${languageName(targetLang)}.`,
    'Reply with a JSON array of strings.',
    'The array length and order must match the input.',
    'Do not add notes.',
  ].join(' ');
  const raw = await complete(settings, system, packJsonList(texts), 1200);
  return unpackJsonList(raw, texts.length);
}

/** Restore punctuation without translating or changing the words. */
export async function punctuateWithOpenAI(
  text: string,
  settings: Settings,
): Promise<string> {
  const raw = await complete(settings, PUNCTUATION_SYSTEM_PROMPT, text, 900);
  const punctuated = parseModelPunctuation(raw);
  if (!punctuated) throw new Error('OpenAIの応答が空です');
  return punctuated;
}

async function complete(
  settings: Settings,
  system: string,
  user: string,
  maxTokens: number,
): Promise<string> {
  const apiKey = settings.openaiApiKey.trim();
  if (!apiKey) throw new Error('OpenAIのAPIキーが未設定です');
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: settings.openaiModel || 'gpt-4o-mini',
      temperature: 0,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  let payload: OpenAIResponse = {};
  try {
    payload = (await response.json()) as OpenAIResponse;
  } catch {
    payload = {};
  }
  if (!response.ok) {
    throw new Error(
      payload.error?.message || `OpenAIエラー (${response.status})`,
    );
  }
  return stripWrappingQuotes(payload.choices?.[0]?.message?.content ?? '');
}

function stripWrappingQuotes(text: string): string {
  const trimmed = text.trim();
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ['「', '」'],
    ["'", "'"],
  ];
  for (const [open, close] of pairs) {
    if (
      trimmed.startsWith(open) &&
      trimmed.endsWith(close) &&
      trimmed.length > open.length + close.length
    ) {
      return trimmed.slice(open.length, -close.length).trim();
    }
  }
  return trimmed;
}
