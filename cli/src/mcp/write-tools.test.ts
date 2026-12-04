import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RecallResult } from '../backends/recall.js';
import { type Config, ConfigSchema } from '../config.js';
import { buildServer } from './server.js';
import type { ToolCtx } from './tools.js';

let vault: string;
const NOW = new Date('2026-12-02T12:00:00Z');

function testConfig(vaultPath: string, judge = false): Config {
  return ConfigSchema.parse({
    version: 7,
    flavor: 'classic',
    vaultPath,
    embeddings: { provider: 'local', baseURL: null },
    recall: { defaultTier: 'fast', httpEndpoint: 'http://127.0.0.1:9' },
    mcp: { registered: [] },
    hooks: { claudeCode: true },
    forge: { groups: {} },
    install: { profile: 'core', teams: false },
    judge: { enabled: judge },
  });
}

const noRecall = async (): Promise<RecallResult> => {
  throw new Error('recall not expected');
};

async function connect(ctx: Partial<ToolCtx> & { config: Config }): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await buildServer({ recall: noRecall, now: () => NOW, ...ctx }).connect(serverSide);
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
}

function textOf(res: unknown): string {
  return (res as { content: Array<{ text: string }> }).content.map((c) => c.text).join('');
}

async function read(rel: string): Promise<string> {
  return readFile(join(vault, rel), 'utf8');
}

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-mcp-w-'));
  await mkdir(join(vault, 'Learnings'), { recursive: true });
  await writeFile(
    join(vault, 'Learnings', 'alpha.md'),
    '---\nkind: learning\ntitle: Alpha\nstatus: active\nupdated: 2026-01-01\n---\n# Alpha\n\n## Notes\n\nold line\n',
  );
  await writeFile(
    join(vault, 'Learnings', 'beta.md'),
    '---\nkind: learning\ntitle: Beta\nstatus: active\nupdated: 2026-01-01\n---\n# Beta\n\nSee [[alpha]].\n',
  );
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('metalmind MCP server: write tools', () => {
  it('create_note writes a stamped note in the kind folder', async () => {
    const client = await connect({ config: testConfig(vault) });
    const res = await client.callTool({
      name: 'create_note',
      arguments: { kind: 'learning', title: 'Gamma idea', body: 'Gamma body.', tags: ['x'] },
    });
    expect(res.isError).toBeFalsy();
    expect(textOf(res)).toContain('Learnings/gamma-idea.md');
    const note = await read('Learnings/gamma-idea.md');
    expect(note).toMatch(/^---\n[\s\S]*kind: learning[\s\S]*created: 2026-12-02/);
    expect(note).toContain('Gamma body.');
  });

  it('create_note refuses when the judge finds a covering note and force is unset', async () => {
    const client = await connect({
      config: testConfig(vault, true),
      gate: async () => ({ refuse: 'Learnings/alpha.md', lines: [], judged: true, supersedes: [] }),
    });
    const res = await client.callTool({
      name: 'create_note',
      arguments: { kind: 'learning', title: 'Alpha again', body: 'same' },
    });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('Learnings/alpha.md already covers this');
    await expect(read('Learnings/alpha-again.md')).rejects.toThrow();
  });

  it('create_note with force creates despite the covering note', async () => {
    const client = await connect({
      config: testConfig(vault, true),
      gate: async () => ({ refuse: 'Learnings/alpha.md', lines: [], judged: true, supersedes: [] }),
    });
    const res = await client.callTool({
      name: 'create_note',
      arguments: { kind: 'learning', title: 'Alpha again', body: 'same', force: true },
    });
    expect(res.isError).toBeFalsy();
    expect(await read('Learnings/alpha-again.md')).toContain('same');
  });

  it('dry_run on create_note writes nothing', async () => {
    const client = await connect({ config: testConfig(vault) });
    const res = await client.callTool({
      name: 'create_note',
      arguments: { kind: 'learning', title: 'Delta', body: 'x', dry_run: true },
    });
    expect(textOf(res)).toContain('would create Learnings/delta.md');
    await expect(read('Learnings/delta.md')).rejects.toThrow();
  });

  it('update_note appends the body and bumps updated', async () => {
    const client = await connect({ config: testConfig(vault) });
    await client.callTool({
      name: 'update_note',
      arguments: { note: 'Learnings/alpha.md', body: 'new line' },
    });
    const note = await read('Learnings/alpha.md');
    expect(note).toContain('new line');
    expect(note).toContain('updated: 2026-12-02');
  });

  it('patch_note replaces text', async () => {
    const client = await connect({ config: testConfig(vault) });
    await client.callTool({
      name: 'patch_note',
      arguments: { note: 'Learnings/alpha.md', find: 'old line', replace: 'fixed line' },
    });
    expect(await read('Learnings/alpha.md')).toContain('fixed line');
  });

  it('supersede_note links the old note to its successor', async () => {
    const client = await connect({ config: testConfig(vault) });
    await client.callTool({
      name: 'supersede_note',
      arguments: { old_note: 'Learnings/alpha.md', new_note: 'Learnings/beta.md' },
    });
    expect(await read('Learnings/alpha.md')).toContain('superseded_by: beta');
    expect(await read('Learnings/beta.md')).toContain('supersedes: alpha');
  });

  it('archive_note moves the note under Archive/', async () => {
    const client = await connect({ config: testConfig(vault) });
    await client.callTool({ name: 'archive_note', arguments: { note: 'Learnings/alpha.md' } });
    expect(await read('Archive/Learnings/alpha.md')).toContain('# Alpha');
  });

  it('rename_note renames and rewrites backlinks', async () => {
    const client = await connect({ config: testConfig(vault) });
    await client.callTool({
      name: 'rename_note',
      arguments: { from: 'Learnings/alpha.md', to: 'alpha-two' },
    });
    expect(await read('Learnings/alpha-two.md')).toContain('# Alpha');
    expect(await read('Learnings/beta.md')).toContain('[[alpha-two]]');
  });

  it('delete_note soft-deletes into .trash and is marked destructive', async () => {
    const client = await connect({ config: testConfig(vault) });
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === 'delete_note')?.annotations?.destructiveHint).toBe(true);
    await client.callTool({ name: 'delete_note', arguments: { note: 'Learnings/alpha.md' } });
    expect((await readdir(join(vault, '.trash'))).some((f) => f.endsWith('alpha.md'))).toBe(true);
  });

  it('a non-today daily target without date is refused', async () => {
    await mkdir(join(vault, 'Daily'), { recursive: true });
    await writeFile(join(vault, 'Daily', '2026-11-01.md'), '# 2026-11-01\n');
    const client = await connect({ config: testConfig(vault) });
    const res = await client.callTool({
      name: 'update_note',
      arguments: { note: 'Daily/2026-11-01.md', body: 'x' },
    });
    expect(res.isError).toBe(true);
  });
});
