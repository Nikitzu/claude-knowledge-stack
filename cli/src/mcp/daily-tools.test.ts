import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RecallResult } from '../backends/recall.js';
import { ConfigSchema } from '../config.js';
import { buildServer } from './server.js';

let vault: string;
const NOW = new Date('2026-12-02T12:00:00Z');

async function connect(): Promise<Client> {
  const config = ConfigSchema.parse({
    version: 7,
    flavor: 'classic',
    vaultPath: vault,
    embeddings: { provider: 'local', baseURL: null },
    recall: { defaultTier: 'fast' },
    mcp: { registered: [] },
    hooks: { claudeCode: true },
    forge: { groups: {} },
    install: { profile: 'core', teams: false },
  });
  const recall = async (): Promise<RecallResult> => {
    throw new Error('recall not expected');
  };
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await buildServer({ config, recall, now: () => NOW }).connect(serverSide);
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
}

function textOf(res: unknown): string {
  return (res as { content: Array<{ text: string }> }).content.map((c) => c.text).join('');
}

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-mcp-d-'));
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('metalmind MCP server: daily tools', () => {
  it('add_action_item appends an unchecked item to today', async () => {
    const client = await connect();
    const res = await client.callTool({
      name: 'add_action_item',
      arguments: { item: 'call the bank' },
    });
    expect(res.isError).toBeFalsy();
    const note = await readFile(join(vault, 'Daily', '2026-12-02.md'), 'utf8');
    expect(note).toMatch(/## Action Items[\s\S]*- \[ \] call the bank/);
  });

  it('add_action_item targets the given date', async () => {
    const client = await connect();
    await client.callTool({
      name: 'add_action_item',
      arguments: { item: 'ship it', date: 'tomorrow' },
    });
    expect(await readFile(join(vault, 'Daily', '2026-12-03.md'), 'utf8')).toContain(
      '- [ ] ship it',
    );
  });

  it('new_daily_note carries open items forward from another day', async () => {
    await mkdir(join(vault, 'Daily'), { recursive: true });
    await writeFile(
      join(vault, 'Daily', '2026-12-01.md'),
      '# 2026-12-01\n\n## Action Items\n\n- [ ] still open\n- [x] done already\n',
    );
    const client = await connect();
    const res = await client.callTool({
      name: 'new_daily_note',
      arguments: { from: '2026-12-01' },
    });
    expect(textOf(res)).toContain('carried 1');
    const note = await readFile(join(vault, 'Daily', '2026-12-02.md'), 'utf8');
    expect(note).toContain('- [ ] still open');
    expect(note).not.toContain('done already');
  });

  it('dry_run on add_action_item writes nothing', async () => {
    const client = await connect();
    const res = await client.callTool({
      name: 'add_action_item',
      arguments: { item: 'x', dry_run: true },
    });
    expect(textOf(res)).toContain('would add');
    await expect(readFile(join(vault, 'Daily', '2026-12-02.md'), 'utf8')).rejects.toThrow();
  });
});
