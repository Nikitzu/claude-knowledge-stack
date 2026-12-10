import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { runCommand } from '../util/exec.js';

export const ENGINE = { pkg: 'metamind-vault-rag', version: '1.0.0' } as const;
export const LEGACY_ENGINE_PACKAGE = 'metalmind-vault-rag';

export const ENGINE_STATE_DIR = join(homedir(), '.metalmind');
export const ENGINE_VENV = join(ENGINE_STATE_DIR, 'engine');
export const RECALL_LOG_PATH = join(ENGINE_STATE_DIR, 'recall-log.ndjson');
export const ENGINE_PYTHON_RANGE = '>=3.11,<3.15';
const ENGINE_PYTHON = join(ENGINE_VENV, 'bin', 'python');

const engineBin = (name: string) => join(ENGINE_VENV, 'bin', `${ENGINE.pkg}-${name}`);
export const VAULT_RAG_SERVER_BIN = engineBin('server');
export const VAULT_RAG_WATCHER_BIN = engineBin('watcher');
export const VAULT_RAG_INDEXER_BIN = engineBin('indexer');
export const VAULT_RAG_DOCTOR_BIN = engineBin('doctor');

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

export async function installedEngineVersion(): Promise<string | null> {
  const res = await runCommand(
    ENGINE_PYTHON,
    ['-c', `import importlib.metadata as m; print(m.version('${ENGINE.pkg}'))`],
    { timeoutMs: 30_000 },
  );
  return res.ok ? res.stdout.trim() || null : null;
}

export async function installVaultRag(
  opts: InstallVaultRagOptions = {},
): Promise<InstallVaultRagResult> {
  if (!opts.reinstall && (await installedEngineVersion()) === ENGINE.version) {
    return { installed: false, alreadyInstalled: true };
  }
  if (opts.skipToolInstall) return { installed: false, alreadyInstalled: false };

  const venv = await runCommand(
    'uv',
    ['venv', '--clear', '--python', ENGINE_PYTHON_RANGE, ENGINE_VENV],
    { timeoutMs: 300_000 },
  );
  if (!venv.ok) throw new Error(`uv venv ${ENGINE_VENV} failed: ${venv.stderr || venv.stdout}`);

  const spec = `${ENGINE.pkg}==${ENGINE.version}`;
  const res = await runCommand('uv', ['pip', 'install', '--python', ENGINE_PYTHON, spec], {
    timeoutMs: 900_000,
  });
  if (!res.ok) throw new Error(`uv pip install ${spec} failed: ${res.stderr || res.stdout}`);
  return { installed: true, alreadyInstalled: false };
}

export async function resolveWatcherBinPath(): Promise<string> {
  if (!existsSync(VAULT_RAG_WATCHER_BIN)) {
    throw new Error(
      `${VAULT_RAG_WATCHER_BIN} not found; run metalmind stamp to install the engine`,
    );
  }
  return VAULT_RAG_WATCHER_BIN;
}

export async function uninstallVaultRag(): Promise<{ uninstalled: boolean }> {
  let uninstalled = existsSync(ENGINE_VENV);
  await rm(ENGINE_VENV, { recursive: true, force: true });
  if ((await installedToolVersion(LEGACY_ENGINE_PACKAGE)) !== null) {
    const res = await runCommand('uv', ['tool', 'uninstall', LEGACY_ENGINE_PACKAGE], {
      timeoutMs: 60_000,
    });
    uninstalled = uninstalled || res.ok;
  }
  return { uninstalled };
}
