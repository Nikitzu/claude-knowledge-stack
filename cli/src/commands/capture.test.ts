import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { runCaptureSwitch, type SwitchDeps } from './capture.js';

function config(over: Partial<Config> = {}): Config {
  return {
    version: 7,
    judge: { enabled: false, model: 'jev-1.13.0', logContent: false },
    flavor: 'classic',
    vaultPath: '/tmp/vault',
    outputStylePriorValue: null,
    embeddings: { provider: 'local', baseURL: null },
    recall: { defaultTier: 'fast', httpEndpoint: null },
    verbose: false,
    mcp: { registered: [] },
    hooks: { claudeCode: true },
    forge: { groups: {} },
    memoryRouting: 'vault-only',
    skills: { eodHook: true, notifications: true },
    hosts: ['claude'],
    ...over,
  } as Config;
}

function deps(cfg: Config | null) {
  const written: Config[] = [];
  const d: SwitchDeps = {
    readConfig: async () => cfg,
    writeConfig: async (c) => {
      written.push(structuredClone(c));
    },
    applyHooks: vi.fn(async () => ({ changed: true })),
  };
  return { d, written };
}

describe('capture on and off', () => {
  it('is off by default: a config without capture has no flag', () => {
    expect(config().capture).toBeUndefined();
  });

  it('on records the flag and adds the hooks', async () => {
    const { d, written } = deps(config());
    expect((await runCaptureSwitch(true, d)).code).toBe(0);
    expect(written[0]?.capture).toEqual({ enabled: true });
    expect(d.applyHooks).toHaveBeenCalledWith(true);
  });

  it('off clears the flag and removes the hooks', async () => {
    const { d, written } = deps(config({ capture: { enabled: true } }));
    const res = await runCaptureSwitch(false, d);
    expect(res.code).toBe(0);
    expect(res.out).toMatch(/still waiting/);
    expect(written[0]?.capture).toBeUndefined();
    expect(d.applyHooks).toHaveBeenCalledWith(false);
  });

  it('refuses on without Claude Code among the hosts', async () => {
    const { d, written } = deps(config({ hosts: ['codex'] }));
    const res = await runCaptureSwitch(true, d);
    expect(res.code).toBe(1);
    expect(res.out).toMatch(/Claude Code only/);
    expect(written).toEqual([]);
    expect(d.applyHooks).not.toHaveBeenCalled();
  });

  it('refuses before init', async () => {
    const { d } = deps(null);
    expect((await runCaptureSwitch(true, d)).code).toBe(1);
  });
});
