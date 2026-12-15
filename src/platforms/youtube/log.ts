export const DUALSUBS_LOG = '[dualsubs]';

export function dualsubsLog(...args: unknown[]): void {
  console.info(DUALSUBS_LOG, ...args);
}

export function dualsubsDebug(...args: unknown[]): void {
  console.debug(DUALSUBS_LOG, ...args);
}

export function dualsubsWarn(...args: unknown[]): void {
  console.warn(DUALSUBS_LOG, ...args);
}
