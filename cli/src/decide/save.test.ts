import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseFrontmatter } from '../scribe/frontmatter.js';
import type { Draft } from './draft.js';
import { decideSave, type SaveDeps } from './save.js';

let vault: string;
const now = () => new Date('2026-12-04T10:00:00Z');

const draft: Draft = {
  title: 'Plugins run commands from a fixed list',
  statement: 'Host plugins may only run commands from an allowlist.',
  why: '- Waived code: the sandbox needs root',
  applies: ['plumb', 'plumb:internal/hosts/**'],
  status: 'locked',
  check: { regex: 'sh -c' },
};

function deps(over: Partial<SaveDeps> = {}): SaveDeps {
  return { vaultRoot: vault, now, duplicateOf: async () => null, ...over };
}

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-decide-save-'));
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('decide save: create', () => {
  it('writes a stamped decision note and returns its vault path', async () => {
    const res = await decideSave({ draft, source: 'plumb:plumb:P1', mode: 'create' }, deps());
    expect(res).toEqual({ saved: 'Work/Decisions/plugins-run-commands-from-a-fixed-list.md' });
    const raw = await readFile(
      join(vault, 'Work/Decisions/plugins-run-commands-from-a-fixed-list.md'),
      'utf8',
    );
    expect(parseFrontmatter(raw).fm).toMatchObject({
      kind: 'decision',
      title: 'Plugins run commands from a fixed list',
      status: 'locked',
      applies: ['plumb', 'plumb:internal/hosts/**'],
      check: { regex: 'sh -c' },
      source: 'plumb:plumb:P1',
    });
    expect(raw).toContain('## Decision\n\nHost plugins may only run commands from an allowlist.');
    expect(raw).toContain('## Why\n\n- Waived code: the sandbox needs root');
  });

  it('keeps a draft as a draft', async () => {
    const res = await decideSave(
      { draft: { ...draft, status: 'draft' }, source: 'plumb:plumb:P1', mode: 'create' },
      deps(),
    );
    const raw = await readFile(join(vault, (res as { saved: string }).saved), 'utf8');
    expect(parseFrontmatter(raw).fm.status).toBe('draft');
  });

  it('writes nothing and names the existing note on a duplicate', async () => {
    const seen: string[][] = [];
    const res = await decideSave(
      { draft, source: 'plumb:plumb:P1', mode: 'create' },
      deps({
        duplicateOf: async (_d, exclude) => {
          seen.push(exclude);
          return 'Work/Decisions/no-shell.md';
        },
      }),
    );
    expect(res).toEqual({ duplicate: 'Work/Decisions/no-shell.md' });
    expect(seen).toEqual([[]]);
    await expect(readdir(join(vault, 'Work', 'Decisions'))).rejects.toThrow();
  });

  it('refuses a draft without a title or with an unknown status', async () => {
    await mkdir(join(vault, 'Work'), { recursive: true });
    await expect(
      decideSave({ draft: { ...draft, title: '' }, source: 's', mode: 'create' }, deps()),
    ).rejects.toThrow(/title/);
    await expect(
      decideSave(
        { draft: { ...draft, status: 'final' as 'draft' }, source: 's', mode: 'create' },
        deps(),
      ),
    ).rejects.toThrow(/status/);
  });
});
