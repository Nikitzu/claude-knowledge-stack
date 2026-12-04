import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runDecide } from './decide.js';

let vault: string;

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-decide-cmd-'));
  await mkdir(join(vault, 'Work', 'Decisions'), { recursive: true });
  await writeFile(
    join(vault, 'Work', 'Decisions', 'no-shell.md'),
    '---\nkind: decision\ntitle: No shell\nstatus: locked\napplies: ["plumb"]\n---\n# No shell\n',
  );
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('metalmind decide check input', () => {
  it('rejects invalid JSON with exit 1 and nothing on stdout', async () => {
    const res = await runDecide('check', {}, { stdin: 'not json', vaultRoot: vault });
    expect(res).toMatchObject({ code: 1, out: '' });
    expect(res.err).toMatch(/JSON/);
  });

  it('rejects a repo that is not a git work tree', async () => {
    const stdin = JSON.stringify({ repo: vault, paths: [], diff: [] });
    const res = await runDecide('check', {}, { stdin, vaultRoot: vault });
    expect(res).toMatchObject({ code: 1, out: '' });
    expect(res.err).toMatch(/git/);
  });
});

describe('metalmind decide list', () => {
  it('prints the decisions in force as JSON on stdout', async () => {
    const res = await runDecide('list', { repo: 'plumb' }, { stdin: '', vaultRoot: vault });
    expect(res.code).toBe(0);
    expect(JSON.parse(res.out)).toEqual([
      { decision: 'no-shell', title: 'No shell', status: 'locked', applies: ['plumb'] },
    ]);
  });
});
