import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(cli, 'package.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(cli, 'mcpb', 'manifest.json'), 'utf8'));
manifest.version = pkg.version;

const stage = mkdtempSync(join(tmpdir(), 'metalmind-mcpb-'));
try {
  mkdirSync(join(stage, 'server'));
  writeFileSync(join(stage, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  copyFileSync(join(cli, 'dist', 'mcp-server.js'), join(stage, 'server', 'index.js'));
  copyFileSync(join(cli, '..', 'LICENSE'), join(stage, 'LICENSE'));
  const out = join(cli, 'dist', 'metalmind.mcpb');
  execFileSync(join(cli, 'node_modules', '.bin', 'mcpb'), ['pack', stage, out], {
    stdio: 'inherit',
  });
} finally {
  rmSync(stage, { recursive: true, force: true });
}
