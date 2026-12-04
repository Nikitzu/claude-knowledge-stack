import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { probeMcpServer } from './probe.js';

const SDK = join(
  __dirname,
  '..',
  '..',
  'node_modules',
  '@modelcontextprotocol',
  'sdk',
  'dist',
  'esm',
);
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mm-probe-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('probeMcpServer', () => {
  it('passes for a server that answers initialize and lists its tools', async () => {
    const script = join(dir, 'server.mjs');
    await writeFile(
      script,
      `import { McpServer } from '${join(SDK, 'server', 'mcp.js')}';
import { StdioServerTransport } from '${join(SDK, 'server', 'stdio.js')}';
const s = new McpServer({ name: 'fake', version: '0' });
s.registerTool('ping', { description: 'ping' }, async () => ({ content: [] }));
await s.connect(new StdioServerTransport());
`,
    );
    const res = await probeMcpServer({ command: process.execPath, args: [script] });
    expect(res).toEqual({ ok: true, detail: 'answers initialize, 1 tools' });
  });

  it('fails for a command that exits without speaking MCP', async () => {
    const res = await probeMcpServer({
      command: process.execPath,
      args: ['-e', 'process.exit(3)'],
    });
    expect(res.ok).toBe(false);
  });

  it('fails for a command that does not exist', async () => {
    const res = await probeMcpServer({ command: join(dir, 'missing-node'), args: [] });
    expect(res.ok).toBe(false);
  });
});
