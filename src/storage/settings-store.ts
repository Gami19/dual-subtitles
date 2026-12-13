import { normalizeSettings } from '../core/settings';
import type { Settings } from '../core/types';
import { STORAGE_KEYS } from './keys';

export async function loadSettings(): Promise<Settings> {
  const bag = await chrome.storage.local.get(STORAGE_KEYS.settings);
  return normalizeSettings(bag[STORAGE_KEYS.settings]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.settings]: normalizeSettings(settings),
  });
}
