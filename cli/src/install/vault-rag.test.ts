import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandResult } from '../util/exec.js';

const runCommand = vi.hoisted(() =>
  vi.fn<(cmd: string, args: string[], opts?: unknown) => Promise<CommandResult>>(),
);

vi.mock('../util/exec.js', () => ({
  runCommand,
}));

function mockResult(partial: Partial<CommandResult>): CommandResult {
  return { stdout: '', stderr: '', ok: true, exitCode: 0, ...partial };
}

const { ENGINE, engineEnv, installVaultRag, uninstallVaultRag } = await import('./vault-rag.js');
const pinned = `${ENGINE.pkg}==${ENGINE.version}`;

describe('installVaultRag', () => {
  beforeEach(() => {
    runCommand.mockReset();
  });

  it('skips when the pinned engine version is already installed', async () => {
    runCommand.mockResolvedValueOnce(
      mockResult({ stdout: `serena v0.1.4\n${ENGINE.pkg} v${ENGINE.version}\n- watcher\n` }),
    );
    const r = await installVaultRag();
    expect(r).toEqual({ installed: false, alreadyInstalled: true });
    expect(runCommand).toHaveBeenCalledTimes(1);
  });

  it('installs the pinned version from PyPI when no engine is installed', async () => {
    runCommand
      .mockResolvedValueOnce(mockResult({ stdout: 'serena v0.1.4\n' }))
      .mockResolvedValueOnce(mockResult({}));
    const r = await installVaultRag();
    expect(r.installed).toBe(true);
    expect(runCommand.mock.calls[1]).toEqual([
      'uv',
      ['tool', 'install', pinned],
      expect.anything(),
    ]);
  });

  it('does not take a tool whose name only starts with the engine name', async () => {
    runCommand
      .mockResolvedValueOnce(mockResult({ stdout: `${ENGINE.pkg}-extra v${ENGINE.version}\n` }))
      .mockResolvedValueOnce(mockResult({}));
    const r = await installVaultRag();
    expect(r.installed).toBe(true);
  });

  it('force-reinstalls when another engine version is installed', async () => {
    runCommand
      .mockResolvedValueOnce(mockResult({ stdout: `${ENGINE.pkg} v0.10.1\n` }))
      .mockResolvedValueOnce(mockResult({}));
    await installVaultRag();
    expect(runCommand.mock.calls[1]?.[1]).toEqual([
      'tool',
      'install',
      '--reinstall',
      '--force',
      pinned,
    ]);
  });

  it('keeps the rerank extra at the pinned version', async () => {
    runCommand
      .mockResolvedValueOnce(mockResult({ stdout: '' }))
      .mockResolvedValueOnce(mockResult({}));
    await installVaultRag({ extras: ['rerank'] });
    expect(runCommand.mock.calls[1]?.[1]).toEqual([
      'tool',
      'install',
      `${ENGINE.pkg}[rerank]==${ENGINE.version}`,
    ]);
  });

  it('throws with the package spec when uv fails', async () => {
    runCommand
      .mockResolvedValueOnce(mockResult({ stdout: '' }))
      .mockResolvedValueOnce(mockResult({ ok: false, stderr: 'no matching distribution' }));
    await expect(installVaultRag()).rejects.toThrow(pinned);
  });
});

describe('uninstallVaultRag', () => {
  beforeEach(() => runCommand.mockReset());

  it('removes the engine and the legacy bundled engine when both are installed', async () => {
    const list = mockResult({ stdout: `${ENGINE.pkg} v1.0.0\nmetalmind-vault-rag v0.11.1\n` });
    runCommand.mockImplementation(async (_cmd, args) =>
      args?.[1] === 'list' ? list : mockResult({}),
    );
    const r = await uninstallVaultRag();
    expect(r.uninstalled).toBe(true);
    const removed = runCommand.mock.calls
      .filter((c) => c[1]?.[1] === 'uninstall')
      .map((c) => c[1][2]);
    expect(removed).toEqual([ENGINE.pkg, 'metalmind-vault-rag']);
  });
});

describe('engineEnv', () => {
  it('points the engine at metalmind state and the vault', () => {
    const env = engineEnv('/v');
    expect(env.VAULT_PATH).toBe('/v');
    expect(env.VAULT_STATE_DIR).toMatch(/\.metalmind$/);
  });
});
