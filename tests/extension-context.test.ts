import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  selectCaptionTrack,
  shownTrackIsTargetLanguage,
} from '../src/core/captions/select-track';
import {
  chromeCall,
  extensionUrl,
  isExtensionContextAlive,
  onExtensionContextInvalidated,
  resetExtensionContextForTests,
} from '../src/core/extension-context';
import type { CaptionTrack } from '../src/core/types';
import { loadSettings } from '../src/storage/settings-store';

const englishTracks: CaptionTrack[] = [
  { baseUrl: 'https://example.com/en', languageCode: 'en', vssId: '.en' },
  { baseUrl: 'https://example.com/ja', languageCode: 'ja', vssId: '.ja' },
];

afterEach(() => {
  resetExtensionContextForTests();
  Reflect.deleteProperty(globalThis, 'chrome');
  vi.restoreAllMocks();
});

describe('extension context', () => {
  it('treats a missing runtime id as invalidated without calling chrome', async () => {
    const get = vi.fn();
    installChrome({ runtime: {}, storage: { local: { get } } });
    const listener = vi.fn();
    onExtensionContextInvalidated(listener);
    await expect(loadSettings()).resolves.toMatchObject({
      enabled: true,
      sourceLang: 'en',
      targetLang: 'ja',
    });
    expect(get).not.toHaveBeenCalled();
    expect(listener).toHaveBeenCalledOnce();
    expect(isExtensionContextAlive()).toBe(false);
    expect(extensionUrl('icons/icon16.png')).toBeUndefined();
  });

  it('swallows an invalidated storage rejection and still selects English captions', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    installChrome({
      runtime: { id: 'ext' },
      storage: {
        local: {
          get: async () => {
            throw new Error('Extension context invalidated.');
          },
        },
      },
    });
    const listener = vi.fn();
    onExtensionContextInvalidated(listener);
    const settings = await loadSettings();
    expect(settings).toMatchObject({
      enabled: true,
      sourceLang: 'en',
      targetLang: 'ja',
    });
    const choice = selectCaptionTrack(
      englishTracks,
      settings.sourceLang,
      settings.targetLang,
    );
    if (!choice) throw new Error('expected an English track');
    expect(choice.track.languageCode).toBe('en');
    expect(shownTrackIsTargetLanguage(choice.track, settings.targetLang)).toBe(
      false,
    );
    await expect(
      chromeCall(async () => {
        throw new Error('Extension context invalidated.');
      }),
    ).resolves.toEqual({ ok: false });
    expect(listener).toHaveBeenCalledOnce();
    expect(info).toHaveBeenCalledWith(
      '[dualsubs] extension was updated; reload the tab',
    );
  });

  it('falls back to defaults when storage fails for another reason', async () => {
    installChrome({
      runtime: { id: 'ext' },
      storage: {
        local: {
          get: async () => {
            throw new Error('quota exceeded');
          },
        },
      },
    });
    await expect(loadSettings()).resolves.toMatchObject({
      sourceLang: 'en',
      targetLang: 'ja',
      enabled: true,
    });
    expect(isExtensionContextAlive()).toBe(true);
  });

  it('returns a chrome-extension URL while the context is alive', () => {
    installChrome({
      runtime: {
        id: 'ext',
        getURL: (path: string) => `chrome-extension://ext/${path}`,
      },
    });
    expect(extensionUrl('icons/icon16.png')).toBe(
      'chrome-extension://ext/icons/icon16.png',
    );
  });
});

function installChrome(value: unknown): void {
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    writable: true,
    value,
  });
}
