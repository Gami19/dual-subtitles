import { parseModelPunctuation } from '../../core/punctuation/parse-response';
import { PUNCTUATION_SYSTEM_PROMPT } from '../../core/punctuation/prompt';
import { compatibleChatCompletionsUrl } from '../../core/punctuation/select';
import type { Settings } from '../../core/types';

interface ChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string };
}

export async function punctuateWithCompatible(
  text: string,
  settings: Settings,
): Promise<string> {
  if (!settings.compatibleBaseUrl || !settings.compatibleModel) {
    throw new Error('OpenAI互換のURLとモデルが未設定です');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (settings.compatibleApiKey)
    headers.Authorization = `Bearer ${settings.compatibleApiKey}`;
  const response = await fetch(
    compatibleChatCompletionsUrl(settings.compatibleBaseUrl),
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: settings.compatibleModel,
        temperature: 0,
        messages: [
          { role: 'system', content: PUNCTUATION_SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
      }),
    },
  );
  let payload: ChatResponse = {};
  try {
    payload = (await response.json()) as ChatResponse;
  } catch {
    payload = {};
  }
  if (!response.ok) {
    throw new Error(
      payload.error?.message || `互換APIエラー (${response.status})`,
    );
  }
  const punctuated = parseModelPunctuation(
    payload.choices?.[0]?.message?.content ?? '',
  );
  if (!punctuated) throw new Error('互換APIの応答が空です');
  return punctuated;
}
