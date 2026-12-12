import { describe, expect, it } from 'vitest';
import {
  classifyEntry,
  parseRecallLog,
  type RecallLogEntry,
  repeatedMisses,
} from './recall-audit.js';

const entry = (over: Partial<RecallLogEntry> = {}): RecallLogEntry => ({
  ts: '2026-12-12T10:00:00Z',
  query: 'q',
  hit_count: 3,
  top_files: ['a.md'],
  top_score: 0.03,
  ...over,
});

describe('classifyEntry', () => {
  it('counts a low band as weak', () => {
    expect(classifyEntry(entry({ confidence: 'low' }))).toBe('weak');
  });

  it('counts high and medium bands as ok, whatever the RRF score', () => {
    expect(classifyEntry(entry({ confidence: 'high', top_score: 0.016 }))).toBe('ok');
    expect(classifyEntry(entry({ confidence: 'medium' }))).toBe('ok');
  });

  it('counts a line without a band as unjudged', () => {
    expect(classifyEntry(entry())).toBe('unjudged');
  });

  it('counts a null band (uncalibrated vault) as unjudged', () => {
    expect(classifyEntry(entry({ confidence: null }))).toBe('unjudged');
  });

  it('counts no hits as zero-hit whatever the band', () => {
    expect(classifyEntry(entry({ hit_count: 0, confidence: 'high' }))).toBe('zero-hit');
  });
});

describe('parseRecallLog', () => {
  const since = Date.parse('2026-12-01T00:00:00Z');

  it('keeps lines inside the window and drops older ones', () => {
    const text = [
      JSON.stringify(entry({ ts: '2026-11-20T00:00:00Z' })),
      JSON.stringify(entry({ ts: '2026-12-05T00:00:00Z' })),
    ].join('\n');
    const { entries, skipped } = parseRecallLog(text, since);
    expect(entries.map((e) => e.ts)).toEqual(['2026-12-05T00:00:00Z']);
    expect(skipped).toBe(0);
  });

  it('skips and counts malformed lines and lines with a bad timestamp', () => {
    const text = [
      '{not json',
      JSON.stringify(entry({ ts: 'yesterday' })),
      '',
      JSON.stringify(entry()),
    ].join('\n');
    const { entries, skipped } = parseRecallLog(text, since);
    expect(entries).toHaveLength(1);
    expect(skipped).toBe(2);
  });
});

describe('repeatedMisses', () => {
  it('groups zero-hit and weak queries by trimmed lowercase text, most frequent first', () => {
    const misses = repeatedMisses([
      entry({ query: 'Foo ', confidence: 'low' }),
      entry({ query: 'foo', hit_count: 0 }),
      entry({ query: 'bar', confidence: 'low' }),
    ]);
    expect(misses[0]).toMatchObject({ query: 'Foo ', count: 2, zeroHit: true });
    expect(misses[1]).toMatchObject({ query: 'bar', count: 1, zeroHit: false });
  });

  it('leaves out unjudged and ok queries', () => {
    expect(repeatedMisses([entry(), entry({ confidence: 'high' })])).toEqual([]);
  });

  it('returns at most 25 groups', () => {
    const many = Array.from({ length: 30 }, (_, i) => entry({ query: `q${i}`, hit_count: 0 }));
    expect(repeatedMisses(many)).toHaveLength(25);
  });
});
