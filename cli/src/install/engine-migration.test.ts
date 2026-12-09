import { describe, expect, it } from 'vitest';
import { type MigrationDeps, migrateEngine } from './engine-migration.js';

function fake(over: Partial<MigrationDeps> = {}) {
  const calls: string[] = [];
  const deps: MigrationDeps = {
    legacyVersion: async () => '0.11.1',
    legacyWatcherBin: async () => '/bin/metalmind-vault-rag-watcher',
    hadRerank: async () => false,
    install: async (extras) => {
      calls.push(`install[${extras.join(',')}]`);
    },
    newWatcherBin: async () => '/bin/metamind-vault-rag-watcher',
    writeWatcher: async (bin) => {
      calls.push(`watcher ${bin}`);
    },
    recallAnswers: async () => {
      calls.push('recall');
      return true;
    },
    removeLegacy: async () => {
      calls.push('remove-legacy');
      return true;
    },
    ...over,
  };
  return { deps, calls };
}

describe('migrateEngine', () => {
  it('does nothing without the bundled engine, so a second stamp is a no-op', async () => {
    const { deps, calls } = fake({ legacyVersion: async () => null });
    expect(await migrateEngine(deps)).toEqual({ status: 'none' });
    expect(calls).toEqual([]);
  });

  it('installs, switches the watcher, checks recall, and only then removes the old engine', async () => {
    const { deps, calls } = fake();
    expect(await migrateEngine(deps)).toEqual({ status: 'migrated' });
    expect(calls).toEqual([
      'install[]',
      'watcher /bin/metamind-vault-rag-watcher',
      'recall',
      'remove-legacy',
    ]);
  });

  it('keeps the rerank extra', async () => {
    const { deps, calls } = fake({ hadRerank: async () => true });
    await migrateEngine(deps);
    expect(calls[0]).toBe('install[rerank]');
  });

  it('leaves everything as it was when the install fails', async () => {
    const { deps, calls } = fake({
      install: async () => {
        throw new Error('no network');
      },
    });
    expect(await migrateEngine(deps)).toEqual({
      status: 'failed',
      step: 'install',
      error: 'no network',
    });
    expect(calls).toEqual([]);
  });

  it('puts the old watcher back when the new unit cannot be written', async () => {
    const written: string[] = [];
    const { deps, calls } = fake({
      writeWatcher: async (bin) => {
        written.push(bin);
        if (bin.includes('metamind')) throw new Error('launchctl failed');
      },
    });
    const r = await migrateEngine(deps);
    expect(r).toMatchObject({ status: 'failed', step: 'watcher' });
    expect(written.at(-1)).toBe('/bin/metalmind-vault-rag-watcher');
    expect(calls).not.toContain('remove-legacy');
  });

  it('puts the old watcher back and keeps the old engine when recall does not answer', async () => {
    const { deps, calls } = fake({ recallAnswers: async () => false });
    const r = await migrateEngine(deps);
    expect(r).toMatchObject({ status: 'failed', step: 'recall' });
    expect(calls.at(-1)).toBe('watcher /bin/metalmind-vault-rag-watcher');
    expect(calls).not.toContain('remove-legacy');
  });

  it('reports a failed removal of the old engine', async () => {
    const { deps } = fake({ removeLegacy: async () => false });
    expect(await migrateEngine(deps)).toMatchObject({ status: 'failed', step: 'remove-legacy' });
  });
});
