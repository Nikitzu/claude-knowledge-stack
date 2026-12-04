import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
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

describe('metalmind decide check with a real command', () => {
  it('runs the listed command in a git work tree and fails on a non-zero exit', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'mm-decide-repo-'));
    try {
      execFileSync('git', ['init', '-q', repo]);
      const name = basename(await realpath(repo));
      await writeFile(
        join(vault, 'Work', 'Decisions', 'lint.md'),
        `---\nkind: decision\ntitle: Lint\nstatus: locked\napplies: ["${name}"]\ncheck: {"command":"strict"}\n---\n# Lint\n`,
      );
      const stdin = JSON.stringify({
        repo,
        paths: ['a.ts'],
        diff: [{ path: 'a.ts', removed: [], added: ['x'] }],
      });
      const res = await runDecide(
        'check',
        {},
        { stdin, vaultRoot: vault, commands: { strict: ['sh', '-c', 'cat >/dev/null; exit 4'] } },
      );
      expect(res.code).toBe(0);
      expect(JSON.parse(res.out)).toMatchObject({
        status: 'fail',
        findings: [{ decision: 'lint', verdict: 'conflict' }],
      });
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  });
});

describe('metalmind decide draft', () => {
  it('prints a draft for a plumb export and writes nothing', async () => {
    const stdin = JSON.stringify({
      change_id: 'P1',
      repo: 'plumb',
      intent: 'Plugins never get a shell.',
      paths: ['a.go'],
      claims: [],
      waivers: [],
      overrides: [],
    });
    const res = await runDecide('draft', {}, { stdin, vaultRoot: vault });
    expect(res.code).toBe(0);
    expect(JSON.parse(res.out)).toMatchObject({
      title: 'Plugins never get a shell',
      status: 'draft',
    });
    expect(await readdir(join(vault, 'Work', 'Decisions'))).toEqual(['no-shell.md']);
  });
});

describe('metalmind decide save', () => {
  it('creates the note and prints its path', async () => {
    const stdin = JSON.stringify({
      draft: {
        title: 'Keep it local',
        statement: 'S',
        why: 'W',
        applies: ['plumb'],
        status: 'locked',
      },
      source: 'plumb:plumb:P1',
      mode: 'create',
    });
    const res = await runDecide(
      'save',
      {},
      { stdin, vaultRoot: vault, duplicateOf: async () => null },
    );
    expect(res.code).toBe(0);
    expect(JSON.parse(res.out)).toEqual({ saved: 'Work/Decisions/keep-it-local.md' });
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
