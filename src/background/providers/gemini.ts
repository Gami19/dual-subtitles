import { parseModelPunctuation } from '../../core/punctuation/parse-response';
import { PUNCTUATION_SYSTEM_PROMPT } from '../../core/punctuation/prompt';
import type { Settings } from '../../core/types';

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  error?: { message?: string };
}

export async function punctuateWithGemini(
  text: string,
  settings: Settings,
): Promise<string> {
  const apiKey = settings.geminiApiKey.trim();
  if (!apiKey) throw new Error('GeminiのAPIキーが未設定です');
  const model = settings.geminiModel || 'gemini-2.5-flash-lite';
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PUNCTUATION_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: { temperature: 0 },
      }),
    },
  );
  let payload: GeminiResponse = {};
  try {
    payload = (await response.json()) as GeminiResponse;
  } catch {
    payload = {};
  }
  if (!response.ok) {
    throw new Error(
      payload.error?.message || `Geminiエラー (${response.status})`,
    );
  }
  const raw =
    payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('') ?? '';
  const punctuated = parseModelPunctuation(raw);
  if (!punctuated) throw new Error('Geminiの応答が空です');
  return punctuated;
}
