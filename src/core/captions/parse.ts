import type { Cue } from '../types';

export interface Json3Segment {
  utf8?: string;
  /** Offset from the event start. YouTube auto-captions use this for each word. */
  tOffsetMs?: number;
}

export interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  /** Present when this event appends text to the current caption window. */
  aAppend?: number;
  segs?: Json3Segment[];
}

export interface Json3Transcript {
  events?: Json3Event[];
}

const DEFAULT_CUE_MS = 3000;

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d+);/g, (full, digits: string) => {
      const codePoint = Number(digits);
      return Number.isFinite(codePoint)
        ? String.fromCodePoint(codePoint)
        : full;
    })
    .replace(/&#x([0-9a-f]+);/gi, (full, hex: string) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isFinite(codePoint)
        ? String.fromCodePoint(codePoint)
        : full;
    });
}

export function normalizeCueText(input: string): string {
  return decodeHtmlEntities(input).replace(/\s+/g, ' ').trim();
}

interface RawCue {
  startMs: number;
  endMs: number | null;
  text: string;
}

export function parseJson3(data: Json3Transcript): Cue[] {
  const events = data.events ?? [];
  const raw: RawCue[] = [];

  for (const event of events) {
    const startMs = event.tStartMs ?? 0;
    if (!event.segs || event.segs.length === 0) {
      const last = raw.at(-1);
      if (last && last.endMs == null) last.endMs = startMs;
      continue;
    }

    const piece = event.segs.map((segment) => segment.utf8 ?? '').join('');
    const last = raw.at(-1);
    if (event.aAppend && last) {
      last.text += piece;
      if (event.dDurationMs != null) last.endMs = startMs + event.dDurationMs;
      continue;
    }

    if (last && last.endMs == null) last.endMs = startMs;
    const endMs =
      event.dDurationMs != null ? startMs + event.dDurationMs : null;
    raw.push({ startMs, endMs, text: piece });
  }

  const cues: Cue[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const item = raw[index];
    if (!item) continue;
    const text = normalizeCueText(item.text);
    if (!text) continue;
    const next = raw[index + 1];
    let endMs = item.endMs ?? next?.startMs ?? item.startMs + DEFAULT_CUE_MS;
    if (endMs <= item.startMs) endMs = item.startMs + DEFAULT_CUE_MS;
    cues.push({ id: 'tmp', startMs: item.startMs, endMs, text });
  }

  return finalizeCues(cues);
}

export function parseTimedTextXml(xml: string): Cue[] {
  return parseTaggedCues(xml, 'text', (attrs) => {
    const start = readAttr(attrs, 'start');
    const dur = readAttr(attrs, 'dur');
    const startSec = start != null ? Number(start) : Number.NaN;
    const durSec = dur != null ? Number(dur) : Number.NaN;
    if (!Number.isFinite(startSec)) return null;
    const startMs = Math.round(startSec * 1000);
    const durationMs =
      Number.isFinite(durSec) && durSec > 0
        ? Math.round(durSec * 1000)
        : DEFAULT_CUE_MS;
    return { startMs, endMs: startMs + durationMs };
  });
}

/** YouTube srv3 uses millisecond `t` / `d` attributes on `<p>` elements. */
export function parseSrv3(xml: string): Cue[] {
  return parseTaggedCues(xml, 'p', (attrs) => {
    const start = readAttr(attrs, 't');
    const dur = readAttr(attrs, 'd');
    const startMs = start != null ? Number(start) : Number.NaN;
    const durMs = dur != null ? Number(dur) : Number.NaN;
    if (!Number.isFinite(startMs)) return null;
    const durationMs =
      Number.isFinite(durMs) && durMs > 0 ? durMs : DEFAULT_CUE_MS;
    return { startMs, endMs: startMs + durationMs };
  });
}

export function parseTranscript(payload: string): Cue[] {
  const trimmed = payload.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const data: unknown = JSON.parse(trimmed);
      if (!data || typeof data !== 'object') return [];
      return parseJson3(data as Json3Transcript);
    } catch {
      return [];
    }
  }
  if (/<text\b/i.test(trimmed)) return parseTimedTextXml(trimmed);
  if (/<p\b/i.test(trimmed)) return parseSrv3(trimmed);
  return [];
}

function parseTaggedCues(
  xml: string,
  tag: string,
  timing: (attrs: string) => { startMs: number; endMs: number } | null,
): Cue[] {
  const cues: Cue[] = [];
  const re = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  for (const match of xml.matchAll(re)) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    const range = timing(attrs);
    const text = normalizeCueText(body);
    if (!range || !text) continue;
    const endMs =
      range.endMs > range.startMs
        ? range.endMs
        : range.startMs + DEFAULT_CUE_MS;
    cues.push({ id: 'tmp', startMs: range.startMs, endMs, text });
  }
  return finalizeCues(cues);
}

function readAttr(attrs: string, name: string): string | null {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = re.exec(attrs);
  return match?.[1] ?? match?.[2] ?? null;
}

function finalizeCues(cues: Cue[]): Cue[] {
  return [...cues]
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)
    .map((cue, index) => ({ ...cue, id: `c${index}` }));
}
