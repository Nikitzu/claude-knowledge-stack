import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CheckDeps, type CheckInput, decideCheck } from './check.js';

let vault: string;

async function decision(stem: string, fm: string): Promise<void> {
  await mkdir(join(vault, 'Work', 'Decisions'), { recursive: true });
  await writeFile(
    join(vault, 'Work', 'Decisions', `${stem}.md`),
    `---\nkind: decision\n${fm}\n---\n# ${stem}\n`,
  );
}

function deps(over: Partial<CheckDeps> = {}): CheckDeps {
  return {
    vaultRoot: vault,
    repoTop: async () => '/work/plumb',
    commands: {},
    runCommand: async () => {
      throw new Error('no command expected');
    },
    ...over,
  };
}

function input(added: string[], path = 'internal/hosts.go'): CheckInput {
  return {
    claim: { id: 'c1' },
    repo: '/work/plumb/internal',
    head: 'abc',
    paths: [path],
    diff: [{ path, removed: [], added }],
  };
}

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'mm-decide-check-'));
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
});

describe('decide check: regex', () => {
  it('fails on an added line that matches a locked decision, naming it', async () => {
    await decision(
      'no-shell',
      'title: Plugins never get a shell\nstatus: locked\napplies: ["plumb:internal/**"]\ncheck: {"regex":"sh -c"}',
    );
    const out = await decideCheck(input(['cmd := exec("sh -c x")']), deps());
    expect(out.status).toBe('fail');
    expect(out.findings).toEqual([
      {
        decision: 'no-shell',
        title: 'Plugins never get a shell',
        verdict: 'conflict',
        reason: expect.stringContaining('internal/hosts.go'),
      },
    ]);
  });

  it('passes when no added line matches', async () => {
    await decision(
      'no-shell',
      'title: T\nstatus: locked\napplies: ["plumb"]\ncheck: {"regex":"sh -c"}',
    );
    const out = await decideCheck(input(['fmt.Println("hi")']), deps());
    expect(out.status).toBe('pass');
    expect(out.findings[0]?.verdict).toBe('pass');
  });

  it('only checks added lines in paths the decision applies to', async () => {
    await decision(
      'no-shell',
      'title: T\nstatus: locked\napplies: ["plumb:internal/**"]\ncheck: {"regex":"sh -c"}',
    );
    const out = await decideCheck(input(['sh -c x'], 'cmd/main.go'), deps());
    expect(out).toMatchObject({ status: 'pass', findings: [] });
  });

  it('ignores draft and superseded decisions and other repos', async () => {
    await decision('draft', 'title: T\nstatus: draft\napplies: ["plumb"]\ncheck: {"regex":"sh"}');
    await decision(
      'old',
      'title: T\nstatus: superseded\nsuperseded_by: x\napplies: ["plumb"]\ncheck: {"regex":"sh"}',
    );
    await decision(
      'other',
      'title: T\nstatus: locked\napplies: ["metalmind"]\ncheck: {"regex":"sh"}',
    );
    const out = await decideCheck(input(['sh -c x']), deps());
    expect(out).toMatchObject({ status: 'pass', findings: [] });
  });

  it('is unknown, not pass, for an invalid regex', async () => {
    await decision('bad', 'title: T\nstatus: locked\napplies: ["plumb"]\ncheck: {"regex":"("}');
    const out = await decideCheck(input(['x']), deps());
    expect(out.status).toBe('unknown');
  });

  it('fails when any decision conflicts even if another is unknown', async () => {
    await decision('a', 'title: A\nstatus: locked\napplies: ["plumb"]\ncheck: {"regex":"sh"}');
    await decision('b', 'title: B\nstatus: locked\napplies: ["plumb"]');
    const out = await decideCheck(input(['sh -c']), deps());
    expect(out.status).toBe('fail');
    expect(out.findings.map((f) => f.verdict).sort()).toEqual(['conflict', 'unknown']);
  });
});

describe('decide check: command checks', () => {
  it('runs a listed command in the repo top level with the input on stdin; exit 0 passes', async () => {
    await decision(
      'lint',
      'title: Lint\nstatus: locked\napplies: ["plumb"]\ncheck: {"command":"no-shell"}',
    );
    const calls: Array<{ argv: string[]; cwd: string; stdin: string }> = [];
    const out = await decideCheck(
      input(['x']),
      deps({
        commands: { 'no-shell': ['sh', 'scripts/no-shell.sh'] },
        runCommand: async (argv, cwd, stdin) => {
          calls.push({ argv, cwd, stdin });
          return { code: 0, timedOut: false };
        },
      }),
    );
    expect(out.status).toBe('pass');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ argv: ['sh', 'scripts/no-shell.sh'], cwd: '/work/plumb' });
    expect(JSON.parse(calls[0]?.stdin ?? '{}')).toMatchObject({ repo: '/work/plumb/internal' });
  });

  it('reports a non-zero exit as a conflict', async () => {
    await decision(
      'lint',
      'title: Lint\nstatus: locked\napplies: ["plumb"]\ncheck: {"command":"no-shell"}',
    );
    const out = await decideCheck(
      input(['x']),
      deps({
        commands: { 'no-shell': ['false'] },
        runCommand: async () => ({ code: 3, timedOut: false }),
      }),
    );
    expect(out.findings[0]).toMatchObject({
      verdict: 'conflict',
      reason: expect.stringContaining('3'),
    });
  });

  it('reports a timeout or a command that did not start as unknown', async () => {
    await decision(
      'lint',
      'title: Lint\nstatus: locked\napplies: ["plumb"]\ncheck: {"command":"no-shell"}',
    );
    for (const result of [
      { code: null, timedOut: true },
      { code: null, timedOut: false },
    ]) {
      const out = await decideCheck(
        input(['x']),
        deps({ commands: { 'no-shell': ['x'] }, runCommand: async () => result }),
      );
      expect(out.status).toBe('unknown');
    }
  });

  it('runs nothing for a command the config does not list', async () => {
    await decision(
      'lint',
      'title: Lint\nstatus: locked\napplies: ["plumb"]\ncheck: {"command":"rm-rf"}',
    );
    const out = await decideCheck(input(['x']), deps());
    expect(out.findings[0]).toMatchObject({
      verdict: 'unknown',
      reason: expect.stringContaining('rm-rf'),
    });
  });
});
