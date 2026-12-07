import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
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

describe('decide save: update and supersede', () => {
  async function existing(): Promise<string> {
    const res = await decideSave(
      {
        draft: { ...draft, title: 'No shell in plugins' },
        source: 'plumb:plumb:P0',
        mode: 'create',
      },
      deps(),
    );
    return (res as { saved: string }).saved;
  }

  it('update appends the statement and why to a target given as a vault path', async () => {
    const target = await existing();
    const res = await decideSave(
      {
        draft: { ...draft, statement: 'Also no exec.', why: 'found another way in' },
        source: 's',
        mode: 'update',
        target,
      },
      deps(),
    );
    expect(res).toEqual({ saved: target });
    const raw = await readFile(join(vault, target), 'utf8');
    expect(raw).toContain('Also no exec.');
    expect(raw).toContain('found another way in');
  });

  it('update accepts a target given as a stem', async () => {
    const target = await existing();
    const res = await decideSave(
      {
        draft: { ...draft, statement: 'Stem works.' },
        source: 's',
        mode: 'update',
        target: 'no-shell-in-plugins',
      },
      deps(),
    );
    expect(res).toEqual({ saved: target });
    expect(await readFile(join(vault, target), 'utf8')).toContain('Stem works.');
  });

  it('supersede creates the new note, skips the target in the duplicate check and links both', async () => {
    const target = await existing();
    const excluded: string[][] = [];
    const res = await decideSave(
      { draft, source: 'plumb:plumb:P2', mode: 'supersede', target },
      deps({
        duplicateOf: async (_d, exclude) => {
          excluded.push(exclude);
          return null;
        },
      }),
    );
    expect(excluded).toEqual([[target]]);
    const saved = (res as { saved: string }).saved;
    expect(saved).toBe('Work/Decisions/plugins-run-commands-from-a-fixed-list.md');
    const old = parseFrontmatter(await readFile(join(vault, target), 'utf8')).fm;
    const neu = parseFrontmatter(await readFile(join(vault, saved), 'utf8')).fm;
    expect(old).toMatchObject({
      status: 'superseded',
      superseded_by: 'plugins-run-commands-from-a-fixed-list',
    });
    expect(neu).toMatchObject({ supersedes: 'no-shell-in-plugins', status: 'locked' });
  });

  it('update and supersede refuse a target that is not a decision note', async () => {
    await mkdir(join(vault, 'Work', 'MOCs'), { recursive: true });
    await writeFile(
      join(vault, 'Work/MOCs/plumb.md'),
      '---\nkind: moc\ntitle: plumb\n---\n\n# plumb\n',
    );
    for (const mode of ['update', 'supersede'] as const) {
      await expect(
        decideSave({ draft, source: 's', mode, target: 'Work/MOCs/plumb.md' }, deps()),
      ).rejects.toThrow(/not a decision note/);
    }
    expect(await readFile(join(vault, 'Work/MOCs/plumb.md'), 'utf8')).not.toContain(
      draft.statement,
    );
    await expect(readdir(join(vault, 'Work', 'Decisions'))).rejects.toThrow();
  });

  it('update and supersede need a target', async () => {
    await expect(decideSave({ draft, source: 's', mode: 'update' }, deps())).rejects.toThrow(
      /target/,
    );
  });
});
