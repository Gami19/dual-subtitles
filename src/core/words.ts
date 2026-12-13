import { createId } from './id';
import type { SavedWord } from './types';

export function createSavedWord(
  input: Omit<SavedWord, 'id' | 'createdAt'> & {
    id?: string;
    createdAt?: number;
  },
): SavedWord {
  const word = input.word.trim();
  if (!word) throw new Error('単語が空です');
  return {
    id: input.id ?? createId(),
    createdAt: input.createdAt ?? Date.now(),
    word,
    meaning: input.meaning.trim(),
    sentence: input.sentence.trim(),
    sentenceTranslation: input.sentenceTranslation.trim(),
    videoId: input.videoId,
    videoUrl: input.videoUrl,
    timestampSec: Math.max(0, Math.floor(input.timestampSec)),
    sourceLang: input.sourceLang,
    targetLang: input.targetLang,
  };
}

export function isSavedWord(value: unknown): value is SavedWord {
  if (!value || typeof value !== 'object') return false;
  const word = value as Partial<SavedWord>;
  return (
    typeof word.id === 'string' &&
    typeof word.word === 'string' &&
    typeof word.meaning === 'string' &&
    typeof word.sentence === 'string' &&
    typeof word.sentenceTranslation === 'string' &&
    typeof word.videoId === 'string' &&
    typeof word.videoUrl === 'string' &&
    typeof word.timestampSec === 'number' &&
    typeof word.createdAt === 'number' &&
    typeof word.sourceLang === 'string' &&
    typeof word.targetLang === 'string'
  );
}

export function sanitizeWords(value: unknown): SavedWord[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isSavedWord).sort((a, b) => b.createdAt - a.createdAt);
}
