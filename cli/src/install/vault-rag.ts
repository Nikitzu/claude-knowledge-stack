import { homedir } from 'node:os';
import { join } from 'node:path';
import { runCommand } from '../util/exec.js';

export const ENGINE = { pkg: 'metamind-vault-rag', version: '1.0.0' } as const;
export const LEGACY_ENGINE_PACKAGE = 'metalmind-vault-rag';

export const VAULT_RAG_PACKAGE = ENGINE.pkg;
export const VAULT_RAG_SERVER_BIN = `${ENGINE.pkg}-server`;
export const VAULT_RAG_WATCHER_BIN = `${ENGINE.pkg}-watcher`;
export const VAULT_RAG_INDEXER_BIN = `${ENGINE.pkg}-indexer`;
export const VAULT_RAG_DOCTOR_BIN = `${ENGINE.pkg}-doctor`;

export const ENGINE_STATE_DIR = join(homedir(), '.metalmind');

export function engineEnv(vaultPath?: string): Record<string, string> {
  return { VAULT_STATE_DIR: ENGINE_STATE_DIR, ...(vaultPath ? { VAULT_PATH: vaultPath } : {}) };
}

export interface InstallVaultRagOptions {
  skipToolInstall?: boolean;
  reinstall?: boolean;
}

export interface InstallVaultRagResult {
  installed: boolean;
  alreadyInstalled: boolean;
}

export async function installedToolVersion(pkg: string): Promise<string | null> {
  const res = await runCommand('uv', ['tool', 'list'], { timeoutMs: 10_000 });
  if (!res.ok) return null;
  for (const line of res.stdout.split('\n')) {
    const [name, version] = line.trim().split(/\s+/);
    if (name === pkg) return version?.replace(/^v/, '') ?? null;
  }
  return null;
}

export async function installVaultRag(
  opts: InstallVaultRagOptions = {},
): Promise<InstallVaultRagResult> {
  const installedVer = await installedToolVersion(ENGINE.pkg);
  if (!opts.reinstall && installedVer === ENGINE.version) {
    return { installed: false, alreadyInstalled: true };
  }
  if (opts.skipToolInstall) return { installed: false, alreadyInstalled: false };

  const spec = `${ENGINE.pkg}==${ENGINE.version}`;
  const force = installedVer !== null || opts.reinstall ? ['--reinstall', '--force'] : [];
  const res = await runCommand('uv', ['tool', 'install', ...force, spec], { timeoutMs: 900_000 });
  if (!res.ok) throw new Error(`uv tool install ${spec} failed: ${res.stderr || res.stdout}`);
  return { installed: true, alreadyInstalled: false };
}

export async function resolveWatcherBinPath(): Promise<string> {
  // Retained for backwards compat; the watcher unit now invokes `uv tool run`
  // directly so this probe is only used as a sanity check that the package is installed.
  const res = await runCommand('which', [VAULT_RAG_WATCHER_BIN]);
  const path = res.stdout.trim();
  if (!res.ok || !path) {
    throw new Error(
      `${VAULT_RAG_WATCHER_BIN} not found on PATH after install - check uv tool bin dir is on your PATH`,
    );
  }
  return path;
}

export async function uninstallVaultRag(): Promise<{ uninstalled: boolean }> {
  let uninstalled = false;
  for (const pkg of [ENGINE.pkg, LEGACY_ENGINE_PACKAGE]) {
    if ((await installedToolVersion(pkg)) === null) continue;
    const res = await runCommand('uv', ['tool', 'uninstall', pkg], { timeoutMs: 60_000 });
    uninstalled = uninstalled || res.ok;
  }
  return { uninstalled };
}
