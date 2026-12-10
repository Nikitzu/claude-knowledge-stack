import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  readConfig: vi.fn(),
  writeConfig: vi.fn(),
  promptHosts: vi.fn(),
  hostsToPersist: vi.fn(() => []),
  setupVault: vi.fn(async () => ({ claudeMdAction: 'unchanged', agentsMdAction: 'unchanged' })),
  installAliases: vi.fn(async () => ({})),
  migrateEngine: vi.fn(async () => ({ status: 'none' })),
  installVaultRag: vi.fn(async () => ({ installed: false, alreadyInstalled: true })),
  resolveWatcherBinPath: vi.fn(async () => '/engine/bin/watcher'),
  installWatcher: vi.fn(async () => ({ unitPath: '/unit', wroteUnit: false })),
  stampClaudeMd: vi.fn(),
  installCodex: vi.fn(),
  installCursor: vi.fn(),
  installAntigravity: vi.fn(),
  stampClaudeDesktop: vi.fn(),
}));

vi.mock('@clack/prompts', () => ({
  intro: vi.fn(),
  outro: vi.fn(),
  cancel: vi.fn(),
  log: { step: vi.fn(), info: vi.fn(), warn: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('../config.js', () => ({ readConfig: m.readConfig, writeConfig: m.writeConfig }));
vi.mock('../install/host-prompt.js', () => ({
  promptHosts: m.promptHosts,
  hostsToPersist: m.hostsToPersist,
}));
vi.mock('../install/vault.js', () => ({ setupVault: m.setupVault }));
vi.mock('../scribe/scribe.js', () => ({
  scribeBackfillType: vi.fn(async () => ({})),
  typeGapSummary: vi.fn(() => ''),
}));
vi.mock('../install/aliases.js', () => ({
  installAliases: m.installAliases,
  describeAliasSourcing: vi.fn(() => ''),
}));
vi.mock('../install/engine-migration.js', () => ({
  migrateEngine: m.migrateEngine,
  defaultMigrationDeps: vi.fn(),
}));
vi.mock('../install/vault-rag.js', () => ({
  ENGINE: { pkg: 'metamind-vault-rag', version: '1.0.0' },
  installVaultRag: m.installVaultRag,
  resolveWatcherBinPath: m.resolveWatcherBinPath,
}));
vi.mock('../install/watcher.js', () => ({ installWatcher: m.installWatcher }));
vi.mock('../install/templates.js', () => ({
  stampClaudeMd: m.stampClaudeMd,
  copyClaudeTemplates: vi.fn(),
  copyClaudeHooks: vi.fn(),
}));
vi.mock('../install/settings.js', () => ({
  applyMemoryRouting: vi.fn(),
  applyMetalmindSessionStartHook: vi.fn(),
}));
vi.mock('../install/output-style-cleanup.js', () => ({ cleanupOutputStyle: vi.fn() }));
vi.mock('../install/codex.js', () => ({ installCodex: m.installCodex }));
vi.mock('../install/cursor.js', () => ({ installCursor: m.installCursor }));
vi.mock('../install/antigravity.js', () => ({ installAntigravity: m.installAntigravity }));
vi.mock('../install/claude-desktop.js', () => ({ stampClaudeDesktop: m.stampClaudeDesktop }));
vi.mock('../install/auto-stamp.js', () => ({ writeStampedVersion: vi.fn() }));
vi.mock('./index-cmd.js', () => ({
  awaitIndexStatus: vi.fn(async () => null),
  promptRebuildIfStale: vi.fn(),
}));

describe('stamp with no host found', () => {
  beforeEach(() => {
    for (const fn of Object.values(m)) fn.mockClear();
    m.readConfig.mockResolvedValue({
      vaultPath: '/vault',
      flavor: 'classic',
      hosts: ['claude'],
      recall: { defaultTier: 'fast', httpEndpoint: null },
    });
    m.promptHosts.mockResolvedValue({ cancelled: false, hosts: [] });
  });

  it('still refreshes the engine and the watcher, and stamps no host', async () => {
    const { stamp } = await import('./stamp.js');
    await stamp({ noPrompt: true });

    expect(m.setupVault).toHaveBeenCalled();
    expect(m.installAliases).toHaveBeenCalled();
    expect(m.installVaultRag).toHaveBeenCalled();
    expect(m.installWatcher).toHaveBeenCalledWith(
      expect.objectContaining({ vaultPath: '/vault', watcherBin: '/engine/bin/watcher' }),
    );
    for (const hostStep of [
      m.stampClaudeMd,
      m.installCodex,
      m.installCursor,
      m.installAntigravity,
      m.stampClaudeDesktop,
    ]) {
      expect(hostStep).not.toHaveBeenCalled();
    }
    expect(m.writeConfig).not.toHaveBeenCalled();
  });
});
