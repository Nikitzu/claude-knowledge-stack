import { recallAuthHeaders } from '../backends/recall-token.js';
import { runCommand } from '../util/exec.js';
import { type UpgradeResult, upgradeEngine } from './engine-upgrade.js';
import {
  describeFailure,
  ENGINE,
  engineDirDeps,
  installedToolVersion,
  installVaultRag,
  LEGACY_ENGINE_PACKAGE,
  resolveWatcherBinPath,
} from './vault-rag.js';
import { installWatcher } from './watcher.js';

export type MigrationStep = 'install' | 'watcher' | 'recall' | 'remove-legacy';

export type MigrationResult =
  | { status: 'none' }
  | { status: 'migrated' }
  | { status: 'failed'; step: MigrationStep; error: string };

export interface MigrationDeps {
  legacyVersion: () => Promise<string | null>;
  legacyWatcherBin: () => Promise<string>;
  install: () => Promise<void>;
  newWatcherBin: () => Promise<string>;
  writeWatcher: (watcherBin: string) => Promise<void>;
  recallAnswers: () => Promise<boolean>;
  removeLegacy: () => Promise<boolean>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function engineAnswers(
  endpoint: string,
  {
    tries = 60,
    delayMs = 2_000,
    version,
  }: { tries?: number; delayMs?: number; version?: string } = {},
): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    try {
      const health = (await (await fetch(`${endpoint}/health`)).json()) as {
        service?: string;
        version?: string;
      };
      if (health.service === ENGINE.pkg && (!version || health.version === version)) {
        const res = await fetch(`${endpoint}/search`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await recallAuthHeaders()) },
          body: JSON.stringify({ query: 'metalmind', k: 1, mode: 'hybrid', neighbors: false }),
        });
        if (res.ok && Array.isArray(((await res.json()) as { hits?: unknown }).hits)) return true;
      }
    } catch {}
    await sleep(delayMs);
  }
  return false;
}

export function defaultMigrationDeps(vaultPath: string, endpoint: string): MigrationDeps {
  return {
    legacyVersion: () => installedToolVersion(LEGACY_ENGINE_PACKAGE),
    legacyWatcherBin: async () =>
      (await runCommand('which', [`${LEGACY_ENGINE_PACKAGE}-watcher`])).stdout.trim(),
    install: async () => {
      await installVaultRag();
    },
    newWatcherBin: resolveWatcherBinPath,
    writeWatcher: async (watcherBin) => {
      await installWatcher({ vaultPath, watcherBin, forceRestart: true });
    },
    recallAnswers: () => engineAnswers(endpoint),
    removeLegacy: async () =>
      (await runCommand('uv', ['tool', 'uninstall', LEGACY_ENGINE_PACKAGE], { timeoutMs: 60_000 }))
        .ok,
  };
}

export async function migrateEngine(deps: MigrationDeps): Promise<MigrationResult> {
  if ((await deps.legacyVersion()) === null) return { status: 'none' };
  const legacyBin = await deps.legacyWatcherBin();
  const fail = (step: MigrationStep, err: unknown): MigrationResult => ({
    status: 'failed',
    step,
    error: err instanceof Error ? err.message : String(err),
  });

  try {
    await deps.install();
  } catch (err) {
    return fail('install', err);
  }

  const rollBack = async () => {
    if (legacyBin) await deps.writeWatcher(legacyBin).catch(() => {});
  };
  try {
    await deps.writeWatcher(await deps.newWatcherBin());
  } catch (err) {
    await rollBack();
    return fail('watcher', err);
  }
  if (!(await deps.recallAnswers())) {
    await rollBack();
    return fail(
      'recall',
      new Error(
        `the new watcher did not answer a recall; ${LEGACY_ENGINE_PACKAGE} is still serving`,
      ),
    );
  }
  if (!(await deps.removeLegacy())) {
    return fail(
      'remove-legacy',
      new Error(`uv tool uninstall ${LEGACY_ENGINE_PACKAGE} failed; remove it by hand`),
    );
  }
  return { status: 'migrated' };
}

export const DEFAULT_RECALL_ENDPOINT = 'http://127.0.0.1:17317';

export async function upgradeEngineInPlace(
  vaultPath: string,
  endpoint: string,
): Promise<UpgradeResult> {
  return upgradeEngine({
    ...engineDirDeps(),
    answeringBefore: () => engineAnswers(endpoint, { tries: 1 }),
    restartWatcher: async () => {
      await installWatcher({
        vaultPath,
        watcherBin: await resolveWatcherBinPath(),
        forceRestart: true,
      });
    },
    recallAnswers: () => engineAnswers(endpoint, { version: ENGINE.version }),
  });
}

export function upgradeReport(r: UpgradeResult): { warn: boolean; text: string } {
  switch (r.status) {
    case 'current':
      return { warn: false, text: '  already current' };
    case 'upgraded':
      return {
        warn: false,
        text: `  ${r.from ? `upgraded from ${r.from} to ${r.to}` : `installed ${r.to}`}${r.recallChecked ? '; recall answers on it' : '; recall not checked (the watcher was not running)'}`,
      };
    default:
      return { warn: true, text: `  ${describeFailure(r)}` };
  }
}
