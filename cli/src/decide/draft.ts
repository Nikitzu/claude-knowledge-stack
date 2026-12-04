import type { DecisionCheck } from './notes.js';

export interface PlumbExport {
  change_id: string;
  repo: string;
  branch?: string;
  merge?: string;
  intent?: string;
  intent_state?: string;
  paths?: string[];
  claims?: Array<{ id: string; statement: string; status: string; summary?: string }>;
  waivers?: Array<{ item: string; reason: string }>;
  overrides?: Array<{ reason: string; decisions?: string[] }>;
  decisions?: unknown[];
}

export interface Draft {
  title: string;
  statement: string;
  why: string;
  applies: string[];
  status: 'draft' | 'locked';
  supersedes?: string;
  check?: DecisionCheck;
}

const TITLE_MAX = 80;

function titleFrom(intent: string): string {
  const first = intent.trim().split(/(?<=[.!?])\s/)[0] ?? '';
  const title = first.replace(/[.!?]+$/, '').trim();
  return title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1).trimEnd()}…` : title;
}

function sharedDirectory(paths: string[]): string | null {
  const dirs = paths.map((p) => p.split('/').slice(0, -1));
  if (dirs.length === 0) return null;
  const first = dirs[0] ?? [];
  let n = 0;
  while (n < first.length && dirs.every((d) => d[n] === first[n])) n++;
  return n > 0 ? first.slice(0, n).join('/') : null;
}

export function decideDraft(ex: PlumbExport): Draft {
  const intent = ex.intent?.trim() ?? '';
  const why = [
    ...(ex.waivers ?? []).map((w) => `- Waived ${w.item}: ${w.reason}`),
    ...(ex.overrides ?? []).map(
      (o) => `- Overrode ${(o.decisions ?? []).join(', ') || 'a decision'}: ${o.reason}`,
    ),
    ...(ex.claims ?? [])
      .filter((c) => c.status === 'verified')
      .map((c) => `- Verified: ${c.statement}`),
  ].join('\n');
  const dir = sharedDirectory(ex.paths ?? []);
  const supersedes = ex.overrides?.find((o) => (o.decisions ?? []).length > 0)?.decisions?.[0];
  return {
    title: titleFrom(intent) || `Decision from ${ex.repo} ${ex.change_id}`,
    statement: intent,
    why,
    applies: dir ? [ex.repo, `${ex.repo}:${dir}/**`] : [ex.repo],
    status: 'draft',
    ...(supersedes ? { supersedes } : {}),
  };
}
