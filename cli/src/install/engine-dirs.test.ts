import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandResult } from '../util/exec.js';

const runCommand = vi.hoisted(() =>
  vi.fn<(cmd: string, args: string[], opts?: unknown) => Promise<CommandResult>>(),
);
vi.mock('../util/exec.js', () => ({ runCommand }));

const { ENGINE, ENGINE_PYTHON_RANGE, installVaultRag } = await import('./vault-rag.js');

const result = (ok: boolean, stdout = ''): CommandResult => ({
  ok,
  stdout,
  stderr: ok ? '' : 'no matching distribution',
  exitCode: ok ? 0 : 1,
});

async function seed(dir: string, version: string) {
  await mkdir(join(dir, 'bin'), { recursive: true });
  await writeFile(join(dir, 'VERSION'), version);
}
const versionIn = async (dir: string) => readFile(join(dir, 'VERSION'), 'utf8').catch(() => null);

describe('installVaultRag builds beside the engine and swaps', () => {
  let base: string;
  let pipOk: boolean;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'mm-engine-'));
    pipOk = true;
    runCommand.mockReset();
    runCommand.mockImplementation(async (cmd, args) => {
      if (cmd === 'uv' && args[0] === 'venv') {
        await mkdir(join(args.at(-1) as string, 'bin'), { recursive: true });
        return result(true);
      }
      if (cmd === 'uv' && args[0] === 'pip') {
        if (!pipOk) return result(false);
        await writeFile(join(dirname(dirname(args[3] as string)), 'VERSION'), ENGINE.version);
        return result(true);
      }
      if (cmd.endsWith(join('bin', 'python'))) {
        const v = await versionIn(dirname(dirname(cmd)));
        return v ? result(true, `${v}\n`) : result(false);
      }
      return result(false);
    });
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('a fresh install builds a relocatable engine.next and moves it to engine', async () => {
    expect(await installVaultRag(base)).toEqual({ installed: true, alreadyInstalled: false });
    expect(await versionIn(join(base, 'engine'))).toBe(ENGINE.version);
    expect(existsSync(join(base, 'engine.next'))).toBe(false);
    expect(existsSync(join(base, 'engine.prev'))).toBe(false);
    const venv = runCommand.mock.calls.find((c) => c[1][0] === 'venv')?.[1];
    expect(venv).toEqual([
      'venv',
      '--clear',
      '--relocatable',
      '--python',
      ENGINE_PYTHON_RANGE,
      join(base, 'engine.next'),
    ]);
    const pip = runCommand.mock.calls.find((c) => c[1][0] === 'pip')?.[1];
    expect(pip).toEqual([
      'pip',
      'install',
      '--python',
      join(base, 'engine.next', 'bin', 'python'),
      `${ENGINE.pkg}==${ENGINE.version}`,
    ]);
  });

  it('leaves a current engine alone', async () => {
    await seed(join(base, 'engine'), ENGINE.version);
    expect(await installVaultRag(base)).toEqual({ installed: false, alreadyInstalled: true });
    expect(runCommand.mock.calls.some((c) => c[1][0] === 'venv')).toBe(false);
  });

  it('upgrades an older engine and removes the old one', async () => {
    await seed(join(base, 'engine'), '0.9.0');
    expect(await installVaultRag(base)).toEqual({ installed: true, alreadyInstalled: false });
    expect(await versionIn(join(base, 'engine'))).toBe(ENGINE.version);
    expect(existsSync(join(base, 'engine.prev'))).toBe(false);
  });

  it('a failed install keeps the working engine and says so', async () => {
    await seed(join(base, 'engine'), '0.9.0');
    pipOk = false;
    await expect(installVaultRag(base)).rejects.toThrow(/previous engine is still installed/);
    expect(await versionIn(join(base, 'engine'))).toBe('0.9.0');
    expect(existsSync(join(base, 'engine.next'))).toBe(false);
  });

  it('restores engine.prev left behind by an interrupted upgrade', async () => {
    await seed(join(base, 'engine.prev'), ENGINE.version);
    await seed(join(base, 'engine.next'), '9.9.9');
    expect(await installVaultRag(base)).toEqual({ installed: false, alreadyInstalled: true });
    expect(await versionIn(join(base, 'engine'))).toBe(ENGINE.version);
    expect(existsSync(join(base, 'engine.next'))).toBe(false);
    expect(existsSync(join(base, 'engine.prev'))).toBe(false);
  });
});
