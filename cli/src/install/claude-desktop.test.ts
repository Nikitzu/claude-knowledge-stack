import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkClaudeDesktop,
  installClaudeDesktop,
  installedExtensionVersion,
} from './claude-desktop.js';

let root: string;
let extensionsDir: string;
let bundlePath: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'mm-desktop-'));
  extensionsDir = join(root, 'Claude Extensions');
  bundlePath = join(root, 'metalmind.mcpb');
  await writeFile(bundlePath, 'zip');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function installExtension(dirName: string, name: string, version: string): Promise<void> {
  await mkdir(join(extensionsDir, dirName), { recursive: true });
  await writeFile(join(extensionsDir, dirName, 'manifest.json'), JSON.stringify({ name, version }));
}

describe('installedExtensionVersion', () => {
  it('is null when Desktop has no extensions folder', async () => {
    expect(await installedExtensionVersion(extensionsDir)).toBeNull();
  });

  it('reads the version of the installed metalmind extension', async () => {
    await installExtension('other.ext', 'other', '9.9.9');
    await installExtension('local.mcpb.nikitzu.metalmind', 'metalmind', '0.31.0');
    expect(await installedExtensionVersion(extensionsDir)).toBe('0.31.0');
  });
});

describe('installClaudeDesktop', () => {
  it('opens the bundle when the extension is not installed', async () => {
    const opened: string[] = [];
    const res = await installClaudeDesktop({
      version: '0.32.0',
      bundlePath,
      extensionsDir,
      open: async (p) => {
        opened.push(p);
      },
    });
    expect(res.action).toBe('opened');
    expect(opened).toEqual([bundlePath]);
  });

  it('opens the bundle when the installed extension is an older version', async () => {
    await installExtension('local.mcpb.nikitzu.metalmind', 'metalmind', '0.31.0');
    const opened: string[] = [];
    const res = await installClaudeDesktop({
      version: '0.32.0',
      bundlePath,
      extensionsDir,
      open: async (p) => {
        opened.push(p);
      },
    });
    expect(res).toMatchObject({ action: 'opened', installed: '0.31.0' });
    expect(opened).toEqual([bundlePath]);
  });

  it('does nothing when the installed extension matches this version', async () => {
    await installExtension('local.mcpb.nikitzu.metalmind', 'metalmind', '0.32.0');
    const opened: string[] = [];
    const res = await installClaudeDesktop({
      version: '0.32.0',
      bundlePath,
      extensionsDir,
      open: async (p) => {
        opened.push(p);
      },
    });
    expect(res.action).toBe('up-to-date');
    expect(opened).toEqual([]);
  });

  it('reports a missing bundle instead of opening nothing', async () => {
    await rm(bundlePath);
    const res = await installClaudeDesktop({
      version: '0.32.0',
      bundlePath,
      extensionsDir,
      open: async () => {
        throw new Error('should not open');
      },
    });
    expect(res.action).toBe('bundle-missing');
  });
});

describe('checkClaudeDesktop', () => {
  it('fails with a remediation when the extension is missing', async () => {
    const res = await checkClaudeDesktop('0.32.0', extensionsDir);
    expect(res.ok).toBe(false);
    expect(res.remediation).toContain('metalmind stamp --host claude-desktop');
  });

  it('fails when the installed extension is an older version', async () => {
    await installExtension('local.mcpb.nikitzu.metalmind', 'metalmind', '0.31.0');
    const res = await checkClaudeDesktop('0.32.0', extensionsDir);
    expect(res).toMatchObject({ ok: false, detail: expect.stringContaining('0.31.0') });
  });

  it('passes when the installed extension matches', async () => {
    await installExtension('local.mcpb.nikitzu.metalmind', 'metalmind', '0.32.0');
    expect((await checkClaudeDesktop('0.32.0', extensionsDir)).ok).toBe(true);
  });
});
