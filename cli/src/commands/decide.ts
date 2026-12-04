import { readConfig } from '../config.js';
import { type CheckInput, decideCheck } from '../decide/check.js';
import { listDecisions } from '../decide/notes.js';
import { runCommand } from '../util/exec.js';

export type DecideSub = 'list' | 'check';

export interface DecideFlags {
  repo?: string;
  all?: boolean;
}

export interface DecideIO {
  stdin: string;
  vaultRoot: string;
  commands?: Record<string, string[]>;
}

function parseJson(stdin: string): unknown {
  try {
    return JSON.parse(stdin);
  } catch {
    throw new Error('stdin is not valid JSON');
  }
}

function parseCheckInput(stdin: string): CheckInput {
  const v = parseJson(stdin) as Partial<CheckInput> | null;
  if (!v || typeof v.repo !== 'string' || !Array.isArray(v.paths) || !Array.isArray(v.diff)) {
    throw new Error('check input needs repo (string), paths (array) and diff (array)');
  }
  return v as CheckInput;
}

async function gitTop(repoPath: string): Promise<string> {
  const res = await runCommand('git', ['-C', repoPath, 'rev-parse', '--show-toplevel']);
  if (!res.ok || !res.stdout.trim()) throw new Error(`not a git work tree: ${repoPath}`);
  return res.stdout.trim();
}

export interface DecideResult {
  code: number;
  out: string;
  err: string;
}

export async function runDecide(
  sub: DecideSub,
  flags: DecideFlags,
  io: DecideIO,
): Promise<DecideResult> {
  try {
    switch (sub) {
      case 'list':
        return { code: 0, out: JSON.stringify(await listDecisions(io.vaultRoot, flags)), err: '' };
      case 'check': {
        const input = parseCheckInput(io.stdin);
        const out = await decideCheck(input, {
          vaultRoot: io.vaultRoot,
          repoTop: gitTop,
          commands: io.commands ?? {},
          runCommand: async () => ({ code: null, timedOut: false }),
        });
        return { code: 0, out: JSON.stringify(out), err: '' };
      }
    }
  } catch (err) {
    return { code: 1, out: '', err: err instanceof Error ? err.message : String(err) };
  }
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

export async function decideCmd(sub: DecideSub, flags: DecideFlags): Promise<void> {
  const config = await readConfig();
  if (!config) {
    process.stderr.write('metalmind decide: not initialized - run `metalmind init` first\n');
    process.exitCode = 1;
    return;
  }
  const stdin = sub === 'list' ? '' : await readStdin();
  const res = await runDecide(sub, flags, {
    stdin,
    vaultRoot: config.vaultPath,
    commands: config.decide?.commands,
  });
  if (res.out) process.stdout.write(`${res.out}\n`);
  if (res.err) process.stderr.write(`metalmind decide ${sub}: ${res.err}\n`);
  process.exitCode = res.code;
}
