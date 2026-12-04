import { readConfig } from '../config.js';
import { listDecisions } from '../decide/notes.js';

export type DecideSub = 'list';

export interface DecideFlags {
  repo?: string;
  all?: boolean;
}

export interface DecideIO {
  stdin: string;
  vaultRoot: string;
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
  const res = await runDecide(sub, flags, { stdin, vaultRoot: config.vaultPath });
  if (res.out) process.stdout.write(`${res.out}\n`);
  if (res.err) process.stderr.write(`metalmind decide ${sub}: ${res.err}\n`);
  process.exitCode = res.code;
}
