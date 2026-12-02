import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { READ_TOOLS } from './tools.js';
import { WRITE_TOOLS } from './write-tools.js';

const manifest = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'mcpb', 'manifest.json'), 'utf8'),
) as { tools: Array<{ name: string }>; server: { type: string; entry_point: string } };

describe('desktop extension manifest', () => {
  it('lists exactly the tools the server registers', () => {
    const served = [...READ_TOOLS, ...WRITE_TOOLS].map((t) => t.name).sort();
    expect(manifest.tools.map((t) => t.name).sort()).toEqual(served);
  });

  it('runs the bundled node entry point', () => {
    expect(manifest.server).toMatchObject({ type: 'node', entry_point: 'server/index.js' });
  });
});
