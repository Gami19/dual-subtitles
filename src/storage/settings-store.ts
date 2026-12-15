import { chromeCall } from '../core/extension-context';
import { normalizeSettings } from '../core/settings';
import type { Settings } from '../core/types';
import { STORAGE_KEYS } from './keys';

/** Storage failures use the built-in defaults so caption loading can continue. */
export async function loadSettings(): Promise<Settings> {
  try {
    const result = await chromeCall(() =>
      chrome.storage.local.get(STORAGE_KEYS.settings),
    );
    if (!result.ok) return normalizeSettings(undefined);
    return normalizeSettings(result.value[STORAGE_KEYS.settings]);
  } catch {
    return normalizeSettings(undefined);
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  const result = await chromeCall(() =>
    chrome.storage.local.set({
      [STORAGE_KEYS.settings]: normalizeSettings(settings),
    }),
  );
  if (!result.ok) return;
}
