import { isRecord } from '../core/guard';
import type { CacheEntry } from '../core/translate/cache';
import { STORAGE_KEYS } from './keys';

export async function loadCache(): Promise<Record<string, CacheEntry>> {
  const bag = await chrome.storage.local.get(STORAGE_KEYS.cache);
  const raw = bag[STORAGE_KEYS.cache];
  if (!isRecord(raw)) return {};
  const entries: Record<string, CacheEntry> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isRecord(value) || typeof value.value !== 'string') continue;
    entries[key] = {
      value: value.value,
      updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : 0,
    };
  }
  return entries;
}

export async function saveCache(
  entries: Record<string, CacheEntry>,
): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.cache]: entries,
  });
}
