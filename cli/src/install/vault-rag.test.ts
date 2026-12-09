import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandResult } from '../util/exec.js';

const runCommand = vi.hoisted(() =>
  vi.fn<(cmd: string, args: string[], opts?: unknown) => Promise<CommandResult>>(),
);

vi.mock('../util/exec.js', () => ({
  runCommand,
}));

const rm = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('node:fs/promises', async (orig) => ({
  ...(await orig<typeof import('node:fs/promises')>()),
  rm,
}));

function mockResult(partial: Partial<CommandResult>): CommandResult {
  return { stdout: '', stderr: '', ok: true, exitCode: 0, ...partial };
}

const { ENGINE, ENGINE_PYTHON_RANGE, ENGINE_VENV, engineEnv, installVaultRag, uninstallVaultRag } =
  await import('./vault-rag.js');
const pinned = `${ENGINE.pkg}==${ENGINE.version}`;

describe('installVaultRag', () => {
  beforeEach(() => {
    runCommand.mockReset();
  });

  it('skips when its own environment already has the pinned version', async () => {
    runCommand.mockResolvedValueOnce(mockResult({ stdout: `${ENGINE.version}\n` }));
    const r = await installVaultRag();
    expect(r).toEqual({ installed: false, alreadyInstalled: true });
    expect(runCommand).toHaveBeenCalledTimes(1);
    expect(runCommand.mock.calls[0]?.[0]).toBe(join(ENGINE_VENV, 'bin', 'python'));
  });

  it('installs into its own environment, never the shared uv tool', async () => {
    runCommand
      .mockResolvedValueOnce(mockResult({ ok: false }))
      .mockResolvedValueOnce(mockResult({}))
      .mockResolvedValueOnce(mockResult({}));
    const r = await installVaultRag();
    expect(r.installed).toBe(true);
    expect(runCommand.mock.calls[1]?.[1]).toEqual([
      'venv',
      '--clear',
      '--python',
      ENGINE_PYTHON_RANGE,
      ENGINE_VENV,
    ]);
    expect(runCommand.mock.calls[2]?.[1]).toEqual([
      'pip',
      'install',
      '--python',
      join(ENGINE_VENV, 'bin', 'python'),
      pinned,
    ]);
    expect(runCommand.mock.calls.some((c) => c[1]?.[0] === 'tool')).toBe(false);
  });

  it('rebuilds the environment when another version is in it', async () => {
    runCommand
      .mockResolvedValueOnce(mockResult({ stdout: '0.10.1\n' }))
      .mockResolvedValueOnce(mockResult({}))
      .mockResolvedValueOnce(mockResult({}));
    const r = await installVaultRag();
    expect(r.installed).toBe(true);
    expect(runCommand.mock.calls[1]?.[1]?.[0]).toBe('venv');
  });

  it('throws with the package spec when the install fails', async () => {
    runCommand
      .mockResolvedValueOnce(mockResult({ ok: false }))
      .mockResolvedValueOnce(mockResult({}))
      .mockResolvedValueOnce(mockResult({ ok: false, stderr: 'no matching distribution' }));
    await expect(installVaultRag()).rejects.toThrow(pinned);
  });
});

describe('uninstallVaultRag', () => {
  beforeEach(() => {
    runCommand.mockReset();
    rm.mockReset();
  });

  it('removes its own environment and the legacy engine, and leaves the shared tool alone', async () => {
    const list = mockResult({ stdout: `${ENGINE.pkg} v1.0.0\nmetalmind-vault-rag v0.11.1\n` });
    runCommand.mockImplementation(async (_cmd, args) =>
      args?.[1] === 'list' ? list : mockResult({}),
    );
    const r = await uninstallVaultRag();
    expect(r.uninstalled).toBe(true);
    expect(rm).toHaveBeenCalledWith(ENGINE_VENV, { recursive: true, force: true });
    const removed = runCommand.mock.calls
      .filter((c) => c[1]?.[1] === 'uninstall')
      .map((c) => c[1][2]);
    expect(removed).toEqual(['metalmind-vault-rag']);
  });
});

describe('engineEnv', () => {
  it('points the engine at metalmind state and the vault', () => {
    const env = engineEnv('/v');
    expect(env.VAULT_PATH).toBe('/v');
    expect(env.VAULT_STATE_DIR).toMatch(/\.metalmind$/);
  });
});
