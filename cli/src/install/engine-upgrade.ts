export type UpgradeStep = 'build' | 'swap' | 'watcher' | 'recall';
export type UpgradeResult =
  | { status: 'current' }
  | { status: 'upgraded'; from: string | null; to: string; recallChecked: boolean }
  | { status: 'rolled-back'; step: UpgradeStep; error: string }
  | { status: 'failed'; step: UpgradeStep; error: string }
  | { status: 'broken'; step: UpgradeStep; error: string; restoreError: string };

export interface UpgradeDeps {
  target: string;
  installedVersion: () => Promise<string | null>;
  answeringBefore: () => Promise<boolean>;
  repairLeftovers: () => Promise<void>;
  build: () => Promise<void>;
  swap: () => Promise<void>;
  restore: () => Promise<void>;
  dropNext: () => Promise<void>;
  dropPrev: () => Promise<void>;
  restartWatcher: () => Promise<void>;
  recallAnswers: () => Promise<boolean>;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function upgradeEngine(deps: UpgradeDeps): Promise<UpgradeResult> {
  await deps.repairLeftovers();
  const from = await deps.installedVersion();
  if (from === deps.target) return { status: 'current' };
  const answering = from !== null && (await deps.answeringBefore());

  const giveUp = async (step: UpgradeStep, err: unknown): Promise<UpgradeResult> => {
    if (from === null) return { status: 'failed', step, error: message(err) };
    try {
      await deps.restore();
    } catch (restoreErr) {
      return { status: 'broken', step, error: message(err), restoreError: message(restoreErr) };
    }
    if (step === 'swap') await deps.dropNext();
    await deps.restartWatcher().catch(() => {});
    return { status: 'rolled-back', step, error: message(err) };
  };

  try {
    await deps.build();
  } catch (err) {
    await deps.dropNext();
    return from === null
      ? { status: 'failed', step: 'build', error: message(err) }
      : { status: 'rolled-back', step: 'build', error: message(err) };
  }
  try {
    await deps.swap();
  } catch (err) {
    return giveUp('swap', err);
  }
  try {
    await deps.restartWatcher();
  } catch (err) {
    return giveUp('watcher', err);
  }
  if (answering) {
    if (!(await deps.recallAnswers())) {
      return giveUp('recall', new Error('the new engine did not answer a recall within 2 minutes'));
    }
  }
  await deps.dropPrev();
  return { status: 'upgraded', from, to: deps.target, recallChecked: answering };
}
