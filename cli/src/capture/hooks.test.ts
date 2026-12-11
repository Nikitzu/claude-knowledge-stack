import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CAPTURE_INSTRUCTION, runPostHook, runPreHook } from './hooks.js';
import { readCaptures } from './store.js';

const payload = (summary: unknown) =>
  JSON.stringify({
    session_id: 'abc',
    cwd: '/work/repo',
    hook_event_name: 'PostCompact',
    trigger: 'manual',
    compact_summary: summary,
  });

describe('compaction hooks', () => {
  let dir: string;
  beforeEach(async () => {
    dir = join(await mkdtemp(join(tmpdir(), 'mm-hooks-')), 'captured');
  });
  afterEach(async () => {
    await rm(join(dir, '..'), { recursive: true, force: true });
  });

  it('pre prints the instruction, under the 10,000 character cap', () => {
    expect(runPreHook('{}')).toBe(CAPTURE_INSTRUCTION);
    expect(runPreHook('not json')).toBe(CAPTURE_INSTRUCTION);
    expect(CAPTURE_INSTRUCTION.length).toBeLessThan(10_000);
    expect(CAPTURE_INSTRUCTION).toContain('<metalmind-decisions>');
    expect(CAPTURE_INSTRUCTION).toContain('8');
    expect(CAPTURE_INSTRUCTION).toMatch(/secret/i);
  });

  it('post stores the block, minus anything secret', async () => {
    const summary = [
      'Summary.',
      '<metalmind-decisions>',
      '- Keep capture off by default | why: it stores conversation content',
      '- Deploy with ghp_abcdefghijklmnopqrstuvwxyz0123 | why: quick',
      '</metalmind-decisions>',
    ].join('\n');
    await runPostHook(payload(summary), dir);
    const [file] = await readCaptures(dir);
    expect(file?.session_id).toBe('abc');
    expect(file?.cwd).toBe('/work/repo');
    expect(file?.items.map((i) => i.decision)).toEqual(['Keep capture off by default']);
    expect(file?.dropped_by_scan).toBe(1);
  });

  it('post stores nothing without a block', async () => {
    await runPostHook(payload('A summary with no decisions.'), dir);
    expect(await readCaptures(dir)).toEqual([]);
  });

  it.each([
    ['invalid JSON', 'not json'],
    ['a missing summary', JSON.stringify({ session_id: 'abc' })],
    ['a non-string summary', payload(42)],
    [
      'a missing session id',
      JSON.stringify({ compact_summary: '<metalmind-decisions>\n- A\n</metalmind-decisions>' }),
    ],
  ])('post never throws on %s', async (_name, input) => {
    await expect(runPostHook(input, dir)).resolves.toBeUndefined();
    expect(await readCaptures(dir)).toEqual([]);
  });
});
