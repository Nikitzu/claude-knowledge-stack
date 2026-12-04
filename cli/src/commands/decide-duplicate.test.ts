import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const findOverlappingNotes = vi.hoisted(() =>
  vi.fn<(opts: { threshold?: number }) => Promise<Array<{ file: string; score: number }>>>(),
);
vi.mock('../scribe/dedup.js', () => ({ findOverlappingNotes }));

import { runDecide } from './decide.js';

let vault: string;

const stdin = JSON.stringify({
  draft: { title: 'Keep it local', statement: 'S', why: 'W', applies: ['plumb'], status: 'locked' },
  source: 'plumb:plumb:P1',
  mode: 'create',
});

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-decide-dup-'));
  findOverlappingNotes.mockReset();
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('decide save duplicate check without the judge', () => {
  it('asks for a 0.8 semantic match and reports a decision note as the duplicate', async () => {
    findOverlappingNotes.mockResolvedValue([
      { file: 'Learnings/keep-local.md', score: 0.9 },
      { file: 'Work/Decisions/keep-local.md', score: 0.85 },
    ]);
    const res = await runDecide('save', {}, { stdin, vaultRoot: vault });
    expect(findOverlappingNotes.mock.calls[0]?.[0]).toMatchObject({ threshold: 0.8 });
    expect(JSON.parse(res.out)).toEqual({ duplicate: 'Work/Decisions/keep-local.md' });
  });

  it('saves when only notes outside Work/Decisions match', async () => {
    findOverlappingNotes.mockResolvedValue([{ file: 'Learnings/keep-local.md', score: 0.95 }]);
    const res = await runDecide('save', {}, { stdin, vaultRoot: vault });
    expect(JSON.parse(res.out)).toEqual({ saved: 'Work/Decisions/keep-it-local.md' });
  });
});
