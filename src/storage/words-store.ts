import type { SavedWord } from '../core/types';
import { sanitizeWords } from '../core/words';
import { STORAGE_KEYS } from './keys';

export async function loadWords(): Promise<SavedWord[]> {
  const bag = await chrome.storage.local.get(STORAGE_KEYS.words);
  return sanitizeWords(bag[STORAGE_KEYS.words]);
}

export async function saveWords(words: readonly SavedWord[]): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.words]: sanitizeWords(words),
  });
}

export async function addWord(word: SavedWord): Promise<SavedWord[]> {
  const words = await loadWords();
  const next = [word, ...words.filter((item) => item.id !== word.id)];
  await saveWords(next);
  return next;
}

export async function deleteWord(id: string): Promise<SavedWord[]> {
  const next = (await loadWords()).filter((word) => word.id !== id);
  await saveWords(next);
  return next;
}

export async function clearWords(): Promise<void> {
  await saveWords([]);
}
