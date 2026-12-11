import { describe, expect, it } from 'vitest';
import { type UpgradeDeps, upgradeEngine } from './engine-upgrade.js';

function fake(over: Partial<UpgradeDeps> = {}) {
  const calls: string[] = [];
  const step = (name: string) => async () => {
    calls.push(name);
  };
  const deps: UpgradeDeps = {
    target: '1.0.1',
    installedVersion: async () => '1.0.0',
    answeringBefore: async () => true,
    repairLeftovers: step('repair'),
    build: step('build'),
    swap: step('swap'),
    restore: step('restore'),
    dropNext: step('dropNext'),
    dropPrev: step('dropPrev'),
    restartWatcher: step('restart'),
    recallAnswers: async () => {
      calls.push('recall');
      return true;
    },
    ...over,
  };
  return { deps, calls };
}

const boom = (msg: string) => async () => {
  throw new Error(msg);
};

describe('upgradeEngine', () => {
  it('does nothing when the installed version is the target', async () => {
    const { deps, calls } = fake({ installedVersion: async () => '1.0.1' });
    expect(await upgradeEngine(deps)).toEqual({ status: 'current' });
    expect(calls).toEqual(['repair']);
  });

  it('builds beside the engine, swaps, checks recall, then drops the old one', async () => {
    const { deps, calls } = fake();
    expect(await upgradeEngine(deps)).toEqual({
      status: 'upgraded',
      from: '1.0.0',
      to: '1.0.1',
      recallChecked: true,
    });
    expect(calls).toEqual(['repair', 'build', 'swap', 'restart', 'recall', 'dropPrev']);
  });

  it('a failed build drops engine.next and never touches the engine', async () => {
    const { deps, calls } = fake({ build: boom('no matching distribution') });
    expect(await upgradeEngine(deps)).toEqual({
      status: 'rolled-back',
      step: 'build',
      error: 'no matching distribution',
    });
    expect(calls).toEqual(['repair', 'dropNext']);
  });

  it('a failed swap restores the old engine and restarts the watcher on it', async () => {
    const { deps, calls } = fake({ swap: boom('EXDEV') });
    expect(await upgradeEngine(deps)).toMatchObject({ status: 'rolled-back', step: 'swap' });
    expect(calls).toEqual(['repair', 'build', 'restore', 'dropNext', 'restart']);
  });

  it('a watcher that will not restart rolls back', async () => {
    let restarts = 0;
    const { deps, calls } = fake({
      restartWatcher: async () => {
        calls.push('restart');
        restarts++;
        if (restarts === 1) throw new Error('unit failed');
      },
    });
    expect(await upgradeEngine(deps)).toMatchObject({ status: 'rolled-back', step: 'watcher' });
    expect(calls).toEqual(['repair', 'build', 'swap', 'restart', 'restore', 'restart']);
  });

  it('says the install is broken, and keeps going, when the old engine cannot be put back', async () => {
    const { deps, calls } = fake({
      swap: boom('EXDEV'),
      restore: boom('engine.prev is missing'),
    });
    expect(await upgradeEngine(deps)).toEqual({
      status: 'broken',
      step: 'swap',
      error: 'EXDEV',
      restoreError: 'engine.prev is missing',
    });
    expect(calls).toEqual(['repair', 'build']);
  });

  it('a new engine that never answers recall is swapped back', async () => {
    let n = 0;
    const { deps, calls } = fake({
      recallAnswers: async () => {
        calls.push('recall');
        return ++n > 1;
      },
    });
    expect(await upgradeEngine(deps)).toMatchObject({ status: 'rolled-back', step: 'recall' });
    expect(calls).toEqual(['repair', 'build', 'swap', 'restart', 'recall', 'restore', 'restart']);
  });

  it('a first install that fails to build has nothing to restore and says so', async () => {
    const { deps, calls } = fake({
      installedVersion: async () => null,
      build: boom('no matching distribution'),
    });
    expect(await upgradeEngine(deps)).toEqual({
      status: 'failed',
      step: 'build',
      error: 'no matching distribution',
    });
    expect(calls).toEqual(['repair', 'dropNext']);
  });

  it('a first install keeps the new engine without a recall check, since no watcher was running', async () => {
    const { deps, calls } = fake({ installedVersion: async () => null });
    expect(await upgradeEngine(deps)).toEqual({
      status: 'upgraded',
      from: null,
      to: '1.0.1',
      recallChecked: false,
    });
    expect(calls).toEqual(['repair', 'build', 'swap', 'restart', 'dropPrev']);
  });

  it('skips the recall check when the watcher was not answering before the upgrade', async () => {
    const { deps, calls } = fake({ answeringBefore: async () => false });
    expect(await upgradeEngine(deps)).toEqual({
      status: 'upgraded',
      from: '1.0.0',
      to: '1.0.1',
      recallChecked: false,
    });
    expect(calls).toEqual(['repair', 'build', 'swap', 'restart', 'dropPrev']);
  });
});
