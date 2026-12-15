const INVALIDATED = /extension context invalidated/i;

let invalidated = false;
const listeners = new Set<() => void>();

export function isInvalidatedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return INVALIDATED.test(message);
}

export function isExtensionContextAlive(): boolean {
  if (invalidated) return false;
  try {
    return Boolean(globalThis.chrome?.runtime?.id);
  } catch (error) {
    if (isInvalidatedError(error)) markExtensionContextInvalidated();
    return false;
  }
}

export function onExtensionContextInvalidated(
  listener: () => void,
): () => void {
  listeners.add(listener);
  if (invalidated) listener();
  return () => {
    listeners.delete(listener);
  };
}

/** Log once and detach chrome listeners. Safe to call more than once. */
export function markExtensionContextInvalidated(): void {
  if (invalidated) return;
  invalidated = true;
  console.info('[dualsubs] extension was updated; reload the tab');
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // Teardown must not become another uncaught error.
    }
  }
}

export type ChromeCall<T> = { ok: true; value: T } | { ok: false };

/**
 * Run a chrome.* call. An invalidated extension resolves `{ ok: false }`
 * instead of rejecting. Other failures still reject.
 */
export async function chromeCall<T>(
  run: () => Promise<T> | T,
): Promise<ChromeCall<T>> {
  if (!isExtensionContextAlive()) {
    markExtensionContextInvalidated();
    return { ok: false };
  }
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    if (isInvalidatedError(error) || !runtimePresent()) {
      markExtensionContextInvalidated();
      return { ok: false };
    }
    throw error;
  }
}

export function extensionUrl(path: string): string | undefined {
  if (!isExtensionContextAlive()) {
    markExtensionContextInvalidated();
    return undefined;
  }
  try {
    return chrome.runtime.getURL(path);
  } catch (error) {
    if (isInvalidatedError(error) || !runtimePresent()) {
      markExtensionContextInvalidated();
      return undefined;
    }
    throw error;
  }
}

export function resetExtensionContextForTests(): void {
  invalidated = false;
  listeners.clear();
}

function runtimePresent(): boolean {
  try {
    return Boolean(globalThis.chrome?.runtime?.id);
  } catch {
    return false;
  }
}
