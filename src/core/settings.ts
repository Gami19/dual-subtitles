import type { PublicSettings, Settings, TranslationEngineId } from './types';

export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 40;

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  sourceLang: 'en',
  targetLang: 'ja',
  fontSize: 20,
  engine: 'google',
  deeplApiKey: '',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  punctuateAsr: false,
};

const ENGINES = new Set<TranslationEngineId>(['google', 'deepl', 'openai']);

export function normalizeSettings(input: unknown): Settings {
  const raw = isSettingsLike(input) ? input : {};
  const engine = ENGINES.has(raw.engine as TranslationEngineId)
    ? (raw.engine as TranslationEngineId)
    : DEFAULT_SETTINGS.engine;
  const sourceLang = cleanLang(
    raw.sourceLang,
    DEFAULT_SETTINGS.sourceLang,
    true,
  );
  const targetCandidate = cleanLang(
    raw.targetLang,
    DEFAULT_SETTINGS.targetLang,
    false,
  );
  const openaiApiKey =
    typeof raw.openaiApiKey === 'string' ? raw.openaiApiKey.trim() : '';
  return {
    enabled:
      typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_SETTINGS.enabled,
    sourceLang,
    targetLang:
      targetCandidate === 'auto'
        ? DEFAULT_SETTINGS.targetLang
        : targetCandidate,
    fontSize: clamp(
      numberOr(raw.fontSize, DEFAULT_SETTINGS.fontSize),
      FONT_SIZE_MIN,
      FONT_SIZE_MAX,
    ),
    engine,
    deeplApiKey:
      typeof raw.deeplApiKey === 'string' ? raw.deeplApiKey.trim() : '',
    openaiApiKey,
    openaiModel:
      typeof raw.openaiModel === 'string' && raw.openaiModel.trim()
        ? raw.openaiModel.trim()
        : DEFAULT_SETTINGS.openaiModel,
    punctuateAsr: raw.punctuateAsr === true && openaiApiKey.length > 0,
  };
}

export function toPublicSettings(settings: Settings): PublicSettings {
  return {
    enabled: settings.enabled,
    sourceLang: settings.sourceLang,
    targetLang: settings.targetLang,
    fontSize: settings.fontSize,
    engine: settings.engine,
    punctuateAsr: settings.punctuateAsr,
  };
}

function isSettingsLike(input: unknown): input is Partial<Settings> {
  return typeof input === 'object' && input !== null;
}

function cleanLang(
  value: unknown,
  fallback: string,
  allowAuto: boolean,
): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (allowAuto && trimmed.toLowerCase() === 'auto') return 'auto';
  if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]+)*$/.test(trimmed)) return fallback;
  return trimmed;
}

function numberOr(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}
