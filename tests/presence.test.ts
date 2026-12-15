import { describe, expect, it } from 'vitest';
import {
  ContentPresence,
  shouldReportCapture,
} from '../src/platforms/youtube/presence';

describe('ContentPresence', () => {
  it('stays connected only while heartbeats arrive', () => {
    let now = 1_000;
    const presence = new ContentPresence(5_000, () => now);
    expect(presence.connected()).toBe(false);
    presence.hear();
    expect(presence.connected()).toBe(true);
    now += 4_999;
    expect(presence.connected()).toBe(true);
    now += 1;
    expect(presence.connected()).toBe(false);
    presence.hear();
    presence.close();
    expect(presence.connected()).toBe(false);
    presence.hear();
    expect(presence.connected()).toBe(false);
  });
});

describe('shouldReportCapture', () => {
  it('logs only the video on the current page', () => {
    expect(shouldReportCapture('abc', 'abc')).toBe(true);
    expect(shouldReportCapture('abc', 'preview')).toBe(false);
    expect(shouldReportCapture('abc', null)).toBe(false);
    expect(shouldReportCapture(null, 'abc')).toBe(false);
  });
});
