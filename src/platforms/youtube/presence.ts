/** How long the page script keeps serving captions after the last content-script heartbeat. */
export const CONTENT_STALE_MS = 5000;

/**
 * The isolated content script says hello and then heartbeats.
 * After an update the old script stops, and this goes quiet.
 */
export class ContentPresence {
  private seenAt = 0;
  private closed = false;

  constructor(
    private readonly staleMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  hear(): void {
    if (this.closed) return;
    this.seenAt = this.now();
  }

  close(): void {
    this.closed = true;
    this.seenAt = 0;
  }

  connected(): boolean {
    if (this.closed || this.seenAt === 0) return false;
    return this.now() - this.seenAt < this.staleMs;
  }
}

/** Log a timedtext capture only for the video currently on the page. */
export function shouldReportCapture(
  pageVideoId: string | null,
  capturedVideoId: string | null,
): boolean {
  return Boolean(
    pageVideoId && capturedVideoId && pageVideoId === capturedVideoId,
  );
}
