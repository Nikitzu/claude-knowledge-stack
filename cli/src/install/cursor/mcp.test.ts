import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addCursorMcpServer, removeCursorMcpServer } from './mcp.js';

const LAUNCH = { command: '/usr/local/bin/node', args: ['/opt/metalmind/dist/cli.js', 'mcp'] };

function tmpMcpJson(): string {
  return join(mkdtempSync(join(tmpdir(), 'mm-cursor-')), 'mcp.json');
}

describe('cursor mcp', () => {
  it('adds a stdio metalmind entry without clobbering existing servers', async () => {
    const mcpJsonPath = tmpMcpJson();
    writeFileSync(mcpJsonPath, JSON.stringify({ mcpServers: { other: { url: 'x' } } }));
    const result = await addCursorMcpServer({ mcpJsonPath, launch: LAUNCH });
    expect(result.action).toBe('added');
    const data = JSON.parse(readFileSync(mcpJsonPath, 'utf8'));
    expect(data.mcpServers.other).toEqual({ url: 'x' });
    expect(data.mcpServers.metalmind).toEqual(LAUNCH);
  });

  it('is idempotent', async () => {
    const mcpJsonPath = tmpMcpJson();
    await addCursorMcpServer({ mcpJsonPath, launch: LAUNCH });
    const second = await addCursorMcpServer({ mcpJsonPath, launch: LAUNCH });
    expect(second.action).toBe('already-present');
  });

  it('replaces the old URL entry with the stdio command', async () => {
    const mcpJsonPath = tmpMcpJson();
    writeFileSync(
      mcpJsonPath,
      JSON.stringify({ mcpServers: { metalmind: { url: 'http://127.0.0.1:17317/mcp' } } }),
    );
    const result = await addCursorMcpServer({ mcpJsonPath, launch: LAUNCH });
    expect(result.action).toBe('added');
    expect(JSON.parse(readFileSync(mcpJsonPath, 'utf8')).mcpServers.metalmind).toEqual(LAUNCH);
  });

  it('refresh-only does nothing when there is no metalmind entry', async () => {
    const mcpJsonPath = tmpMcpJson();
    writeFileSync(mcpJsonPath, JSON.stringify({ mcpServers: { other: { url: 'x' } } }));
    const result = await addCursorMcpServer({ mcpJsonPath, launch: LAUNCH, onlyIfPresent: true });
    expect(result.action).toBe('absent');
    expect(JSON.parse(readFileSync(mcpJsonPath, 'utf8')).mcpServers.metalmind).toBeUndefined();
  });

  it('removeCursorMcpServer deletes only the metalmind entry', async () => {
    const mcpJsonPath = tmpMcpJson();
    writeFileSync(mcpJsonPath, JSON.stringify({ mcpServers: { other: { url: 'x' } } }));
    await addCursorMcpServer({ mcpJsonPath, launch: LAUNCH });
    const result = await removeCursorMcpServer({ mcpJsonPath });
    expect(result.action).toBe('removed');
    const data = JSON.parse(readFileSync(mcpJsonPath, 'utf8'));
    expect(data.mcpServers.other).toBeDefined();
    expect(data.mcpServers.metalmind).toBeUndefined();
  });
});
