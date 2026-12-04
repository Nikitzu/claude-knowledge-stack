import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RecallOptions, RecallResult } from '../backends/recall.js';
import { type Config, ConfigSchema } from '../config.js';
import { buildServer, SERVER_INSTRUCTIONS } from './server.js';
import type { ToolCtx } from './tools.js';

let vault: string;

function testConfig(vaultPath: string): Config {
  return ConfigSchema.parse({
    version: 7,
    flavor: 'classic',
    vaultPath,
    embeddings: { provider: 'local', baseURL: null },
    recall: { defaultTier: 'fast' },
    mcp: { registered: [] },
    hooks: { claudeCode: true },
    forge: { groups: {} },
    install: { profile: 'core', teams: false },
  });
}

function fakeRecall(transport: 'http' | 'stdio', seen: RecallOptions[] = []) {
  return async (opts: RecallOptions): Promise<RecallResult> => {
    seen.push(opts);
    const text = `1. [0.050] Learnings/alpha.md › (root)\n   snippet for ${opts.query}`;
    return { tool: 'http:search', text, raw: { content: [{ type: 'text', text }] }, transport };
  };
}

async function connect(ctx: ToolCtx): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await buildServer(ctx).connect(serverSide);
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
}

function textOf(res: unknown): string {
  const content = (res as { content: Array<{ type: string; text: string }> }).content;
  return content.map((c) => c.text).join('');
}

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-mcp-'));
  await mkdir(join(vault, 'Learnings'), { recursive: true });
  await writeFile(
    join(vault, 'Learnings', 'alpha.md'),
    '---\nkind: learning\ntitle: Alpha\nproject: demo\nstatus: active\n---\n# Alpha\n\nAlpha body.\n',
  );
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('metalmind MCP server: read tools', () => {
  it('lists the read tools as read-only', async () => {
    const client = await connect({ config: testConfig(vault), recall: fakeRecall('http') });
    const { tools } = await client.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    for (const name of ['recall', 'read_note', 'list_notes']) {
      expect(byName[name]?.annotations?.readOnlyHint).toBe(true);
    }
  });

  it('sends instructions that name recall and create_note in the first 512 characters', async () => {
    const client = await connect({ config: testConfig(vault), recall: fakeRecall('http') });
    const head = (client.getInstructions() ?? '').slice(0, 512);
    expect(head).toBe(SERVER_INSTRUCTIONS.slice(0, 512));
    expect(head).toContain('recall');
    expect(head).toContain('create_note');
  });

  it('recall returns the compact hits for the query and depth', async () => {
    const seen: RecallOptions[] = [];
    const client = await connect({ config: testConfig(vault), recall: fakeRecall('http', seen) });
    const res = await client.callTool({
      name: 'recall',
      arguments: { query: 'alpha idea', depth: 'deep' },
    });
    expect(textOf(res)).toContain('Learnings/alpha.md');
    expect(seen[0]).toMatchObject({
      query: 'alpha idea',
      tier: 'deep',
      compact: true,
      vaultPath: vault,
    });
  });

  it('recall says when the watcher was down and the stdio fallback answered', async () => {
    const client = await connect({ config: testConfig(vault), recall: fakeRecall('stdio') });
    const res = await client.callTool({ name: 'recall', arguments: { query: 'alpha' } });
    expect(textOf(res)).toMatch(/watcher was unreachable/);
  });

  it('read_note returns the full note text', async () => {
    const client = await connect({ config: testConfig(vault), recall: fakeRecall('http') });
    const res = await client.callTool({
      name: 'read_note',
      arguments: { note: 'Learnings/alpha.md' },
    });
    expect(textOf(res)).toContain('Alpha body.');
  });

  it('list_notes filters by kind and project', async () => {
    const client = await connect({ config: testConfig(vault), recall: fakeRecall('http') });
    const res = await client.callTool({
      name: 'list_notes',
      arguments: { kind: 'learning', project: 'demo' },
    });
    expect(textOf(res)).toContain('Learnings/alpha.md');
  });

  it('list_notes returns the most recently modified notes', async () => {
    const client = await connect({ config: testConfig(vault), recall: fakeRecall('http') });
    const res = await client.callTool({ name: 'list_notes', arguments: { recent: 5 } });
    expect(textOf(res)).toContain('Learnings/alpha.md');
  });

  it('a failing tool returns isError and the server keeps answering', async () => {
    const client = await connect({ config: testConfig(vault), recall: fakeRecall('http') });
    const bad = await client.callTool({
      name: 'read_note',
      arguments: { note: 'Learnings/missing.md' },
    });
    expect(bad.isError).toBe(true);
    expect(textOf(bad)).toMatch(/note not found/);
    const good = await client.callTool({
      name: 'read_note',
      arguments: { note: 'Learnings/alpha.md' },
    });
    expect(good.isError).toBeFalsy();
  });
});
