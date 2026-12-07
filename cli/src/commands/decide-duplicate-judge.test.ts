import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const gateDraft = vi.hoisted(() => vi.fn<() => Promise<{ refuse: string | null }>>());
vi.mock('../judge/scribe-gate.js', () => ({ gateDraft, realGateDeps: () => ({}) }));

import { runDecide } from './decide.js';

let vault: string;

const stdin = JSON.stringify({
  draft: { title: 'Keep it local', statement: 'S', why: 'W', applies: ['plumb'], status: 'locked' },
  source: 'plumb:plumb:P1',
  mode: 'create',
});

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-decide-dup-judge-'));
  gateDraft.mockReset();
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('decide save duplicate check with the judge', () => {
  it('saves the decision when the judge matches a note outside Work/Decisions, like a MOC', async () => {
    gateDraft.mockResolvedValue({ refuse: 'Work/MOCs/plumb.md' });
    const res = await runDecide('save', {}, { stdin, vaultRoot: vault, judgeEnabled: true });
    expect(JSON.parse(res.out)).toEqual({ saved: 'Work/Decisions/keep-it-local.md' });
  });

  it('reports a decision note the judge matches as the duplicate', async () => {
    gateDraft.mockResolvedValue({ refuse: 'Work/Decisions/keep-local.md' });
    const res = await runDecide('save', {}, { stdin, vaultRoot: vault, judgeEnabled: true });
    expect(JSON.parse(res.out)).toEqual({ duplicate: 'Work/Decisions/keep-local.md' });
  });
});
