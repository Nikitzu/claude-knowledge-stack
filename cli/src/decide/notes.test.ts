import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  appliesTo,
  type DecisionNote,
  inForce,
  listDecisions,
  loadDecisions,
  matchGlob,
} from './notes.js';

let vault: string;

async function decision(stem: string, fm: string): Promise<void> {
  await mkdir(join(vault, 'Work', 'Decisions'), { recursive: true });
  await writeFile(
    join(vault, 'Work', 'Decisions', `${stem}.md`),
    `---\nkind: decision\n${fm}\n---\n# ${stem}\n`,
  );
}

function note(applies: string[]): DecisionNote {
  return { stem: 's', relPath: 'Work/Decisions/s.md', title: 's', status: 'locked', applies };
}

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-decide-notes-'));
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('matchGlob', () => {
  it('follows plumb globs: * stays in a segment, ** crosses them', () => {
    expect(matchGlob('internal/**', 'internal/hosts/a.go')).toBe(true);
    expect(matchGlob('internal/**', 'internalx/a.go')).toBe(false);
    expect(matchGlob('*.md', 'README.md')).toBe(true);
    expect(matchGlob('*.md', 'docs/a.md')).toBe(false);
    expect(matchGlob('**/*.md', 'docs/a.md')).toBe(true);
    expect(matchGlob('**/*.md', 'a.md')).toBe(true);
    expect(matchGlob('a?c.txt', 'abc.txt')).toBe(true);
  });
});

describe('appliesTo', () => {
  it('is null for another repo', () => {
    expect(appliesTo(note(['plumb']), 'metalmind', ['a.ts'])).toBeNull();
  });
  it('is [] for a bare repo entry: the whole repo', () => {
    expect(appliesTo(note(['plumb']), 'plumb', ['a.go'])).toEqual([]);
  });
  it('returns the changed paths a repo:glob entry matches', () => {
    expect(appliesTo(note(['plumb:internal/**']), 'plumb', ['internal/x.go', 'cmd/y.go'])).toEqual([
      'internal/x.go',
    ]);
  });
  it('is null when no changed path matches the glob', () => {
    expect(appliesTo(note(['plumb:internal/**']), 'plumb', ['cmd/y.go'])).toBeNull();
  });
});

describe('loadDecisions and inForce', () => {
  it('reads decision notes with their frontmatter', async () => {
    await decision(
      'no-shell',
      'title: No shell\nstatus: locked\napplies: ["plumb"]\ncheck: {"regex":"sh -c"}',
    );
    const [n] = await loadDecisions(vault);
    expect(n).toMatchObject({
      stem: 'no-shell',
      title: 'No shell',
      status: 'locked',
      applies: ['plumb'],
      check: { regex: 'sh -c' },
    });
  });

  it('drops superseded notes from the decisions in force', async () => {
    await decision('old', 'title: Old\nstatus: superseded\nsuperseded_by: new\napplies: ["plumb"]');
    await decision('new', 'title: New\nstatus: locked\napplies: ["plumb"]');
    expect(inForce(await loadDecisions(vault)).map((n) => n.stem)).toEqual(['new']);
  });

  it('is empty when the vault has no decisions folder', async () => {
    expect(await loadDecisions(vault)).toEqual([]);
  });
});

describe('listDecisions', () => {
  beforeEach(async () => {
    await decision('old', 'title: Old\nstatus: superseded\nsuperseded_by: new\napplies: ["plumb"]');
    await decision('new', 'title: New\nstatus: locked\napplies: ["plumb:internal/**"]');
    await decision('mm', 'title: MM\nstatus: draft\napplies: ["metalmind"]');
  });

  it('lists decisions in force', async () => {
    expect((await listDecisions(vault, {})).map((d) => d.decision).sort()).toEqual(['mm', 'new']);
  });

  it('filters to one repo', async () => {
    expect((await listDecisions(vault, { repo: 'plumb' })).map((d) => d.decision)).toEqual(['new']);
  });

  it('includes superseded notes with --all', async () => {
    const all = await listDecisions(vault, { all: true });
    expect(all.find((d) => d.decision === 'old')).toMatchObject({ superseded_by: 'new' });
  });
});
