import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.js';
import { parseFrontmatter } from '../scribe/frontmatter.js';
import { kindFromFolder, resolveNotePath, scribeCreate } from '../scribe/scribe.js';

const now = () => new Date('2026-12-04T10:00:00Z');
let vault: string;

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-decision-kind-'));
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('decision note kind', () => {
  it('lives in Work/Decisions, not Work', () => {
    expect(kindFromFolder('Work/Decisions/no-shell.md')).toBe('decision');
    expect(kindFromFolder('Work/other.md')).toBe('work');
    expect(resolveNotePath('decision:no-shell', '/v')).toBe('/v/Work/Decisions/no-shell.md');
  });

  it('scribe create stamps a decision as active', async () => {
    const res = await scribeCreate(
      { kind: 'decision', title: 'No shell in plugins', body: 'Plugins never get a shell.' },
      { vaultRoot: vault, now },
    );
    expect(res.relPath).toBe(join('Work', 'Decisions', 'no-shell-in-plugins.md'));
    const { fm } = parseFrontmatter(await readFile(res.path, 'utf8'));
    expect(fm).toMatchObject({ kind: 'decision', type: 'decision', status: 'active' });
  });

  it('extra frontmatter sets status, lists and a check mapping that read back as written', async () => {
    const res = await scribeCreate(
      {
        kind: 'decision',
        title: 'No shell in plugins',
        body: 'x',
        extra: {
          status: 'locked',
          applies: ['plumb', 'plumb:internal/**'],
          check: { regex: 'sh -c' },
          source: 'plumb:plumb:P1',
        },
      },
      { vaultRoot: vault, now },
    );
    const { fm } = parseFrontmatter(await readFile(res.path, 'utf8'));
    expect(fm).toMatchObject({
      status: 'locked',
      applies: ['plumb', 'plumb:internal/**'],
      check: { regex: 'sh -c' },
      source: 'plumb:plumb:P1',
    });
  });
});

describe('decide.commands in config', () => {
  const base = {
    version: 7,
    flavor: 'classic',
    vaultPath: '/v',
    embeddings: { provider: 'local', baseURL: null },
    recall: { defaultTier: 'fast' },
    mcp: { registered: [] },
    hooks: { claudeCode: true },
    forge: { groups: {} },
    install: { profile: 'core', teams: false },
  };

  it('is optional', () => {
    expect(ConfigSchema.parse(base).decide).toBeUndefined();
  });

  it('keeps listed commands as argv arrays', () => {
    const cfg = ConfigSchema.parse({
      ...base,
      decide: { commands: { 'no-shell': ['sh', 'x.sh'] } },
    });
    expect(cfg.decide?.commands['no-shell']).toEqual(['sh', 'x.sh']);
  });
});
