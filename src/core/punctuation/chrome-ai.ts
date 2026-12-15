import { parseModelPunctuation } from './parse-response';
import { PUNCTUATION_SYSTEM_PROMPT } from './prompt';
import type { ChromeAiAvailability } from './select';

/** Same options must be passed to availability() and create(). */
export const CHROME_AI_SESSION_OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en', 'ja'] }],
  expectedOutputs: [{ type: 'text', languages: ['en', 'ja'] }],
} as const;

interface DownloadProgressEvent {
  loaded?: number;
}

interface ChromeAiMonitor {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: DownloadProgressEvent) => void,
  ): void;
}

interface LanguageModelSession {
  prompt(input: string): Promise<string>;
  destroy?: () => void;
}

interface LanguageModelFactory {
  availability?: (options?: object) => Promise<string>;
  capabilities?: () => Promise<{ available?: string }>;
  create: (options?: object) => Promise<LanguageModelSession>;
}

interface ChromeAiGlobal {
  LanguageModel?: LanguageModelFactory;
  ai?: { languageModel?: LanguageModelFactory };
  chrome?: { aiOriginTrial?: { languageModel?: LanguageModelFactory } };
}

export function getLanguageModelFactory(): LanguageModelFactory | null {
  const root = globalThis as typeof globalThis & ChromeAiGlobal;
  return (
    root.LanguageModel ??
    root.chrome?.aiOriginTrial?.languageModel ??
    root.ai?.languageModel ??
    null
  );
}

export async function readChromeAiAvailability(): Promise<ChromeAiAvailability> {
  const factory = getLanguageModelFactory();
  if (!factory) return 'missing';
  try {
    if (typeof factory.availability === 'function') {
      const value = await factory.availability(CHROME_AI_SESSION_OPTIONS);
      if (isAvailability(value)) return value;
    }
    if (typeof factory.capabilities === 'function') {
      const caps = await factory.capabilities();
      if (caps.available === 'readily') return 'available';
      if (caps.available === 'after-download') return 'downloadable';
      if (caps.available === 'no') return 'unavailable';
    }
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}

/** Starts the Gemini Nano download. Call this from a click handler. */
export async function downloadChromeAiModel(
  onProgress?: (loaded: number) => void,
): Promise<void> {
  const factory = getLanguageModelFactory();
  if (!factory) throw new Error('この Chrome では内蔵 AI を使えません');
  const session = await factory.create({
    ...CHROME_AI_SESSION_OPTIONS,
    monitor(monitor: ChromeAiMonitor) {
      monitor.addEventListener('downloadprogress', (event) => {
        onProgress?.(event.loaded ?? 0);
      });
    },
  });
  session.destroy?.();
}

export async function promptChromeAi(transcript: string): Promise<string> {
  const factory = getLanguageModelFactory();
  if (!factory) throw new Error('この Chrome では内蔵 AI を使えません');
  const availability = await readChromeAiAvailability();
  if (availability !== 'available') {
    throw new Error(`内蔵 AI はまだ使えません（${availability}）`);
  }
  const session = await factory.create({
    ...CHROME_AI_SESSION_OPTIONS,
    initialPrompts: [{ role: 'system', content: PUNCTUATION_SYSTEM_PROMPT }],
  });
  try {
    const raw = await session.prompt(transcript);
    const text = parseModelPunctuation(raw);
    if (!text) throw new Error('内蔵 AI の応答が空です');
    return text;
  } finally {
    session.destroy?.();
  }
}

function isAvailability(
  value: string,
): value is Exclude<ChromeAiAvailability, 'missing'> {
  return (
    value === 'available' ||
    value === 'downloadable' ||
    value === 'downloading' ||
    value === 'unavailable'
  );
}
