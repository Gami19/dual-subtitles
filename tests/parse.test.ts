import { describe, expect, it } from 'vitest';
import {
  parseJson3,
  parseSrv3,
  parseTimedTextXml,
  parseTranscript,
} from '../src/core/captions/parse';

describe('parseJson3', () => {
  it('joins segments and keeps timed cues', () => {
    const cues = parseJson3({
      events: [
        {
          tStartMs: 1040,
          dDurationMs: 3280,
          segs: [{ utf8: 'Hello' }, { utf8: ' world' }],
        },
        { tStartMs: 4320, dDurationMs: 2000, segs: [{ utf8: 'Next line' }] },
      ],
    });
    expect(cues).toEqual([
      { id: 'c0', startMs: 1040, endMs: 4320, text: 'Hello world' },
      { id: 'c1', startMs: 4320, endMs: 6320, text: 'Next line' },
    ]);
  });

  it('appends rolling caption events and closes them on an empty event', () => {
    const cues = parseJson3({
      events: [
        { tStartMs: 0, segs: [{ utf8: 'Hello' }] },
        { tStartMs: 400, aAppend: 1, segs: [{ utf8: ' world' }] },
        { tStartMs: 1800 },
      ],
    });
    expect(cues).toEqual([
      { id: 'c0', startMs: 0, endMs: 1800, text: 'Hello world' },
    ]);
  });

  it('decodes entities and collapses whitespace', () => {
    const cues = parseJson3({
      events: [
        {
          tStartMs: 0,
          dDurationMs: 1000,
          segs: [{ utf8: 'Rock &#39;n&#39; roll\n&amp; more' }],
        },
      ],
    });
    expect(cues[0]?.text).toBe("Rock 'n' roll & more");
  });

  it('skips blank cues', () => {
    const cues = parseJson3({
      events: [
        { tStartMs: 0, dDurationMs: 500, segs: [{ utf8: '\n' }] },
        { tStartMs: 500, dDurationMs: 500, segs: [{ utf8: 'Keep' }] },
      ],
    });
    expect(cues.map((cue) => cue.text)).toEqual(['Keep']);
  });
});

describe('parseTimedTextXml', () => {
  it('reads start and duration in seconds', () => {
    const xml = `<?xml version="1.0" encoding="utf-8" ?>
      <transcript>
        <text start="1.5" dur="2.25">Hello &amp; welcome</text>
        <text start="4" dur="1">Line two</text>
      </transcript>`;
    expect(parseTimedTextXml(xml)).toEqual([
      { id: 'c0', startMs: 1500, endMs: 3750, text: 'Hello & welcome' },
      { id: 'c1', startMs: 4000, endMs: 5000, text: 'Line two' },
    ]);
  });
});

describe('parseSrv3', () => {
  it('reads millisecond attributes and strips inner tags', () => {
    const xml = `<timedtext>
      <body>
        <p t="1000" d="1500"><s>Hello</s><s> there</s></p>
      </body>
    </timedtext>`;
    expect(parseSrv3(xml)).toEqual([
      { id: 'c0', startMs: 1000, endMs: 2500, text: 'Hello there' },
    ]);
  });
});

describe('parseTranscript', () => {
  it('detects json3 and xml', () => {
    expect(
      parseTranscript(
        '{"events":[{"tStartMs":0,"dDurationMs":1000,"segs":[{"utf8":"Hi"}]}]}',
      )[0]?.text,
    ).toBe('Hi');
    expect(parseTranscript('<text start="0" dur="1">Hi</text>')[0]?.text).toBe(
      'Hi',
    );
    expect(parseTranscript('not a transcript')).toEqual([]);
    expect(parseTranscript('{')).toEqual([]);
  });
});
