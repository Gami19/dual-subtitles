import { chromeCall } from '../core/extension-context';
import type { SavedWord } from '../core/types';
import { sanitizeWords } from '../core/words';
import { STORAGE_KEYS } from './keys';

export async function loadWords(): Promise<SavedWord[]> {
  try {
    const result = await chromeCall(() =>
      chrome.storage.local.get(STORAGE_KEYS.words),
    );
    if (!result.ok) return [];
    return sanitizeWords(result.value[STORAGE_KEYS.words]);
  } catch {
    return [];
  }
}

export async function saveWords(words: readonly SavedWord[]): Promise<void> {
  const result = await chromeCall(() =>
    chrome.storage.local.set({
      [STORAGE_KEYS.words]: sanitizeWords(words),
    }),
  );
  if (!result.ok) {
    throw new Error('拡張機能が更新されました。タブを再読み込みしてください');
  }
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
