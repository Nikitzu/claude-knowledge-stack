import { basename } from 'node:path';
import { CONFLICT_ABOVE, PASS_BELOW } from './judge.js';
import { appliesTo, type DecisionNote, inForce, loadDecisions } from './notes.js';

export interface Hunk {
  path: string;
  removed: string[];
  added: string[];
}

export interface CheckInput {
  claim?: unknown;
  repo: string;
  head?: string;
  paths: string[];
  diff: Hunk[];
}

export type Verdict = 'conflict' | 'pass' | 'unknown';

export interface Finding {
  decision: string;
  title: string;
  verdict: Verdict;
  reason: string;
}

export interface CheckOutput {
  status: 'pass' | 'fail' | 'unknown';
  summary: string;
  artifacts: string[];
  findings: Finding[];
}

export interface CheckDeps {
  vaultRoot: string;
  repoTop: (repoPath: string) => Promise<string>;
  commands: Record<string, string[]>;
  runCommand: (
    argv: string[],
    cwd: string,
    stdin: string,
  ) => Promise<{ code: number | null; timedOut: boolean }>;
  judge?: (note: DecisionNote, hunks: Hunk[]) => Promise<number | null>;
}

function regexVerdict(pattern: string, hunks: Hunk[]): Omit<Finding, 'decision' | 'title'> {
  let re: RegExp;
  try {
    re = new RegExp(pattern);
  } catch {
    return { verdict: 'unknown', reason: `check regex /${pattern}/ does not compile` };
  }
  for (const hunk of hunks) {
    const line = hunk.added.find((l) => re.test(l));
    if (line !== undefined) {
      return {
        verdict: 'conflict',
        reason: `${hunk.path} adds "${line.trim().slice(0, 120)}", which matches /${pattern}/`,
      };
    }
  }
  return { verdict: 'pass', reason: `no added line matches /${pattern}/` };
}

async function commandVerdict(
  name: string,
  input: CheckInput,
  top: string,
  deps: CheckDeps,
): Promise<Omit<Finding, 'decision' | 'title'>> {
  const argv = deps.commands[name];
  if (!argv) {
    return {
      verdict: 'unknown',
      reason: `check command "${name}" is not listed under decide.commands in the metalmind config`,
    };
  }
  const res = await deps.runCommand(argv, top, JSON.stringify(input));
  if (res.timedOut) return { verdict: 'unknown', reason: `check command "${name}" timed out` };
  if (res.code === null)
    return { verdict: 'unknown', reason: `check command "${name}" did not run` };
  if (res.code === 0) return { verdict: 'pass', reason: `check command "${name}" passed` };
  return { verdict: 'conflict', reason: `check command "${name}" exited ${res.code}` };
}

async function verdictFor(
  note: DecisionNote,
  hunks: Hunk[],
  input: CheckInput,
  top: string,
  deps: CheckDeps,
): Promise<Omit<Finding, 'decision' | 'title'>> {
  if (note.check?.regex !== undefined) return regexVerdict(note.check.regex, hunks);
  if (note.check?.command !== undefined)
    return commandVerdict(note.check.command, input, top, deps);
  if (!deps.judge) {
    return { verdict: 'unknown', reason: 'no deterministic check and the judge was not asked' };
  }
  const p = await deps.judge(note, hunks).catch(() => null);
  if (p === null) return { verdict: 'unknown', reason: 'the judge did not answer' };
  if (p > CONFLICT_ABOVE)
    return { verdict: 'conflict', reason: `the judge reads a contradiction (${p.toFixed(2)})` };
  if (p < PASS_BELOW)
    return { verdict: 'pass', reason: `the judge reads no contradiction (${p.toFixed(2)})` };
  return { verdict: 'unknown', reason: `the judge is unsure (${p.toFixed(2)})` };
}

export function overall(findings: Finding[]): CheckOutput['status'] {
  if (findings.some((f) => f.verdict === 'conflict')) return 'fail';
  if (findings.some((f) => f.verdict === 'unknown')) return 'unknown';
  return 'pass';
}

function summarize(findings: Finding[]): string {
  if (findings.length === 0) return 'no locked decision applies';
  const conflicts = findings.filter((f) => f.verdict === 'conflict').length;
  const unknown = findings.filter((f) => f.verdict === 'unknown').length;
  const parts = [`${findings.length} locked decision${findings.length === 1 ? '' : 's'} checked`];
  if (conflicts) parts.push(`${conflicts} conflict${conflicts === 1 ? '' : 's'}`);
  if (unknown) parts.push(`${unknown} unknown`);
  return parts.join(', ');
}

export async function decideCheck(input: CheckInput, deps: CheckDeps): Promise<CheckOutput> {
  const top = await deps.repoTop(input.repo);
  const repo = basename(top);
  const locked = inForce(await loadDecisions(deps.vaultRoot)).filter((n) => n.status === 'locked');
  const findings: Finding[] = [];
  for (const note of locked) {
    const matched = appliesTo(note, repo, input.paths);
    if (matched === null) continue;
    const hunks =
      matched.length === 0 ? input.diff : input.diff.filter((h) => matched.includes(h.path));
    findings.push({
      decision: note.stem,
      title: note.title,
      ...(await verdictFor(note, hunks, input, top, deps)),
    });
  }
  return { status: overall(findings), summary: summarize(findings), artifacts: [], findings };
}
