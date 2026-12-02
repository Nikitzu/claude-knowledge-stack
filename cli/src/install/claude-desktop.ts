import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { log } from '@clack/prompts';
import { runCommand } from '../util/exec.js';

export const CLAUDE_DESKTOP_DIR = join(homedir(), 'Library', 'Application Support', 'Claude');
export const CLAUDE_DESKTOP_EXTENSIONS_DIR = join(CLAUDE_DESKTOP_DIR, 'Claude Extensions');

export function bundledMcpbPath(): string {
  return join(dirname(fileURLToPath(import.meta.url)), 'metalmind.mcpb');
}

export async function installedExtensionVersion(
  extensionsDir: string = CLAUDE_DESKTOP_EXTENSIONS_DIR,
): Promise<string | null> {
  const dirs = await readdir(extensionsDir).catch(() => [] as string[]);
  for (const dir of dirs) {
    const raw = await readFile(join(extensionsDir, dir, 'manifest.json'), 'utf8').catch(() => null);
    if (!raw) continue;
    try {
      const manifest = JSON.parse(raw) as { name?: unknown; version?: unknown };
      if (manifest.name === 'metalmind' && typeof manifest.version === 'string') {
        return manifest.version;
      }
    } catch {}
  }
  return null;
}

async function openWithDesktop(path: string): Promise<void> {
  const res = await runCommand('open', [path]);
  if (!res.ok) throw new Error(`open ${path} failed: ${res.stderr || res.stdout}`);
}

export interface InstallClaudeDesktopResult {
  action: 'opened' | 'up-to-date' | 'bundle-missing';
  installed: string | null;
  bundlePath: string;
}

export async function installClaudeDesktop(opts: {
  version: string;
  bundlePath?: string;
  extensionsDir?: string;
  open?: (path: string) => Promise<void>;
}): Promise<InstallClaudeDesktopResult> {
  const bundlePath = opts.bundlePath ?? bundledMcpbPath();
  const installed = await installedExtensionVersion(opts.extensionsDir);
  if (installed === opts.version) return { action: 'up-to-date', installed, bundlePath };
  if (!existsSync(bundlePath)) return { action: 'bundle-missing', installed, bundlePath };
  await (opts.open ?? openWithDesktop)(bundlePath);
  return { action: 'opened', installed, bundlePath };
}

export async function checkClaudeDesktop(
  version: string,
  extensionsDir?: string,
): Promise<{ name: string; ok: boolean; detail: string; remediation?: string }> {
  const installed = await installedExtensionVersion(extensionsDir);
  const name = 'claude-desktop-extension';
  const remediation =
    'Run `metalmind stamp --host claude-desktop` and confirm the install in Claude Desktop.';
  if (installed === null)
    return { name, ok: false, detail: 'metalmind extension not installed', remediation };
  if (installed !== version) {
    return { name, ok: false, detail: `extension is ${installed}, CLI is ${version}`, remediation };
  }
  return { name, ok: true, detail: `metalmind ${installed} installed` };
}

export async function stampClaudeDesktop(version: string): Promise<void> {
  log.step('Claude Desktop extension');
  const res = await installClaudeDesktop({ version });
  if (res.action === 'up-to-date') {
    log.info(`  metalmind ${res.installed} already installed`);
  } else if (res.action === 'bundle-missing') {
    log.warn(`  ${res.bundlePath} not found; reinstall metalmind to get the bundle`);
  } else {
    const replaces = res.installed ? ` (replaces ${res.installed})` : '';
    log.info(`  opened ${res.bundlePath}; confirm the install in Claude Desktop${replaces}`);
  }
}
