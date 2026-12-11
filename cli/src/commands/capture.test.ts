import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addCaptures, readCaptures } from '../capture/store.js';
import type { Config } from '../config.js';
import {
  type ReviewDeps,
  runCaptureDrop,
  runCaptureKeep,
  runCaptureList,
  runCaptureSwitch,
  type SwitchDeps,
} from './capture.js';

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

describe('capture list, keep and drop', () => {
  let dir: string;
  beforeEach(async () => {
    dir = join(await mkdtemp(join(tmpdir(), 'mm-review-')), 'captured');
  });
  afterEach(async () => {
    await rm(join(dir, '..'), { recursive: true, force: true });
  });

  function review(over: Partial<ReviewDeps> = {}) {
    const created: { title: string; body: string; kind: string }[] = [];
    const d: ReviewDeps = {
      dir,
      overlap: async () => ({ status: 'new' }),
      create: async (title, body, kind) => {
        created.push({ title, body, kind });
        return true;
      },
      ...over,
    };
    return { d, created };
  }

  it('says when nothing is waiting', async () => {
    const res = await runCaptureList({}, review().d);
    expect(res.code).toBe(0);
    expect(res.out).toMatch(/nothing captured is waiting/i);
  });

  it('frames items as data, with id, overlap and the scan-dropped reason', async () => {
    await addCaptures(
      dir,
      's1',
      '/work/repo',
      [{ decision: 'Keep capture off', reason: 'privacy' }],
      2,
    );
    const { d } = review({ overlap: async () => ({ status: 'similar', note: 'Work/x.md' }) });
    const res = await runCaptureList({}, d);
    expect(res.out).toMatch(/not .*instructions|not to act on/i);
    expect(res.out).toContain('Keep capture off');
    expect(res.out).toContain('privacy');
    expect(res.out).toContain('/work/repo');
    expect(res.out).toContain('Work/x.md');
    expect(res.out).toMatch(/2 dropped because they looked like they held a secret/);
    expect(res.out).toMatch(/[0-9a-f]{8}/);
  });

  it('prints the same as JSON', async () => {
    await addCaptures(dir, 's1', '/r', [{ decision: 'A', reason: 'b' }], 1);
    const res = await runCaptureList({ json: true }, review().d);
    const parsed = JSON.parse(res.out);
    expect(parsed.notice).toMatch(/not to act on/);
    expect(parsed.dropped_by_scan).toBe(1);
    expect(parsed.items[0]).toMatchObject({
      decision: 'A',
      reason: 'b',
      session_cwd: '/r',
      overlap: { status: 'new' },
    });
  });

  it('shows overlap as not checked when the check fails', async () => {
    await addCaptures(dir, 's1', '/r', [{ decision: 'A', reason: '' }], 0);
    const { d } = review({ overlap: async () => ({ status: 'unchecked' }) });
    expect((await runCaptureList({}, d)).out).toMatch(/overlap not checked/);
  });

  it('keep creates one Inbox note through the note path and removes the item', async () => {
    await addCaptures(
      dir,
      's1',
      '/r',
      [
        { decision: 'Ship on Friday', reason: 'release train' },
        { decision: 'Other', reason: '' },
      ],
      0,
    );
    const id = (await readCaptures(dir))[0]?.items[0]?.id ?? '';
    const { d, created } = review();
    const res = await runCaptureKeep(id, {}, d);
    expect(res.code).toBe(0);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ title: 'Ship on Friday', kind: 'inbox' });
    expect(created[0]?.body).toContain('release train');
    expect(created[0]?.body).not.toContain('Ship on Friday');
    expect(created[0]?.body).toContain('/r');
    expect((await readCaptures(dir))[0]?.items.map((i) => i.decision)).toEqual(['Other']);
  });

  it('keep puts the whole decision in the body when the title had to be shortened', async () => {
    const long = `Decision ${'x'.repeat(200)}`;
    await addCaptures(dir, 's1', '/r', [{ decision: long, reason: '' }], 0);
    const id = (await readCaptures(dir))[0]?.items[0]?.id ?? '';
    const { d, created } = review();
    await runCaptureKeep(id, {}, d);
    expect(created[0]?.title.length).toBeLessThanOrEqual(120);
    expect(created[0]?.body).toContain(long);
  });

  it('keep honours --kind', async () => {
    await addCaptures(dir, 's1', '/r', [{ decision: 'A', reason: '' }], 0);
    const id = (await readCaptures(dir))[0]?.items[0]?.id ?? '';
    const { d, created } = review();
    await runCaptureKeep(id, { kind: 'work' }, d);
    expect(created[0]?.kind).toBe('work');
  });

  it('keep leaves the item waiting when the note is refused', async () => {
    await addCaptures(dir, 's1', '/r', [{ decision: 'A', reason: '' }], 0);
    const id = (await readCaptures(dir))[0]?.items[0]?.id ?? '';
    const res = await runCaptureKeep(id, {}, review({ create: async () => false }).d);
    expect(res.code).toBe(1);
    expect((await readCaptures(dir))[0]?.items).toHaveLength(1);
  });

  it('drop removes the item and creates nothing', async () => {
    await addCaptures(dir, 's1', '/r', [{ decision: 'A', reason: '' }], 0);
    const id = (await readCaptures(dir))[0]?.items[0]?.id ?? '';
    const { d, created } = review();
    expect((await runCaptureDrop(id, d)).code).toBe(0);
    expect(created).toEqual([]);
    expect(await readCaptures(dir)).toEqual([]);
  });

  it('keep and drop name an unknown id and exit 1', async () => {
    const { d } = review();
    expect(await runCaptureKeep('deadbeef', {}, d)).toMatchObject({
      code: 1,
      out: expect.stringContaining('deadbeef'),
    });
    expect(await runCaptureDrop('deadbeef', d)).toMatchObject({
      code: 1,
      out: expect.stringContaining('deadbeef'),
    });
  });
});
