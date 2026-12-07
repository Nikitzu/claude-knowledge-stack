import { spawn } from 'node:child_process';
import { JUDGE_MODEL, readConfig } from '../config.js';
import { type CheckInput, decideCheck } from '../decide/check.js';
import { decideDraft, type PlumbExport } from '../decide/draft.js';
import { makeJudge } from '../decide/judge.js';
import { listDecisions } from '../decide/notes.js';
import {
  decideSave,
  decisionBody,
  isDecisionPath,
  type SaveDeps,
  type SaveInput,
} from '../decide/save.js';
import { judgeEnabled } from '../judge/client.js';
import { gateDraft, realGateDeps } from '../judge/scribe-gate.js';
import { findOverlappingNotes } from '../scribe/dedup.js';
import { KIND_DIRS } from '../scribe/scribe.js';
import { runCommand } from '../util/exec.js';

export type DecideSub = 'list' | 'check' | 'draft' | 'save';

export interface DecideFlags {
  repo?: string;
  all?: boolean;
  judge?: boolean;
}

export interface DecideIO {
  stdin: string;
  vaultRoot: string;
  commands?: Record<string, string[]>;
  judgeModel?: string;
  judgeEnabled?: boolean;
  httpEndpoint?: string | null;
  duplicateOf?: SaveDeps['duplicateOf'];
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

const CHECK_COMMAND_TIMEOUT_MS = 60_000;

function runCheckCommand(
  argv: string[],
  cwd: string,
  stdin: string,
): Promise<{ code: number | null; timedOut: boolean }> {
  return new Promise((resolve) => {
    const [cmd, ...args] = argv;
    if (!cmd) {
      resolve({ code: null, timedOut: false });
      return;
    }
    const child = spawn(cmd, args, { cwd, stdio: ['pipe', 'ignore', 'ignore'] });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, CHECK_COMMAND_TIMEOUT_MS);
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ code: null, timedOut: false });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: timedOut ? null : code, timedOut });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(stdin);
  });
}

const DUPLICATE_SCORE = 0.8;

function realDuplicateOf(io: DecideIO): SaveDeps['duplicateOf'] {
  return async (draft, exclude) => {
    const body = decisionBody(draft);
    if (io.judgeEnabled) {
      const gate = await gateDraft({
        draft: { title: draft.title, body, kind: 'decision' },
        exclude,
        ...realGateDeps({
          vaultRoot: io.vaultRoot,
          httpEndpoint: io.httpEndpoint ?? null,
          model: io.judgeModel ?? JUDGE_MODEL,
          command: 'scribe-create',
        }),
      });
      const match = gate.refuse;
      return match && isDecisionPath(match) && !exclude.includes(match) ? match : null;
    }
    const hits = await findOverlappingNotes({
      title: draft.title,
      body,
      httpEndpoint: io.httpEndpoint,
      threshold: DUPLICATE_SCORE,
    });
    return hits.find((h) => isDecisionPath(h.file) && !exclude.includes(h.file))?.file ?? null;
  };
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
      case 'save': {
        const input = parseJson(io.stdin) as SaveInput | null;
        if (!input || typeof input.source !== 'string' || !input.mode) {
          throw new Error('save input needs draft, source and mode');
        }
        const res = await decideSave(input, {
          vaultRoot: io.vaultRoot,
          duplicateOf: io.duplicateOf ?? realDuplicateOf(io),
        });
        return { code: 0, out: JSON.stringify(res), err: '' };
      }
      case 'draft': {
        const ex = parseJson(io.stdin) as PlumbExport | null;
        if (!ex || typeof ex.repo !== 'string') throw new Error('draft input needs repo (string)');
        return { code: 0, out: JSON.stringify(decideDraft(ex)), err: '' };
      }
      case 'check': {
        const input = parseCheckInput(io.stdin);
        const out = await decideCheck(input, {
          vaultRoot: io.vaultRoot,
          repoTop: gitTop,
          commands: io.commands ?? {},
          runCommand: runCheckCommand,
          judge: flags.judge ? makeJudge(io.judgeModel ?? JUDGE_MODEL) : undefined,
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
    judgeModel: config.judge.model,
    judgeEnabled: judgeEnabled(config.judge),
    httpEndpoint: config.recall.httpEndpoint,
  });
  if (res.out) process.stdout.write(`${res.out}\n`);
  if (res.err) process.stderr.write(`metalmind decide ${sub}: ${res.err}\n`);
  process.exitCode = res.code;
}
