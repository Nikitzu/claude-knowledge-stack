import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { frontmatterList, frontmatterString, parseFrontmatter } from '../scribe/frontmatter.js';
import { KIND_DIRS } from '../scribe/scribe.js';

export interface DecisionCheck {
  regex?: string;
  command?: string;
}

export interface DecisionNote {
  stem: string;
  relPath: string;
  title: string;
  status: string;
  applies: string[];
  check?: DecisionCheck;
  supersededBy?: string;
  source?: string;
  body?: string;
}

export interface DecisionListEntry {
  decision: string;
  title: string;
  status: string;
  applies: string[];
  check?: DecisionCheck;
  superseded_by?: string;
}

function readCheck(value: unknown): DecisionCheck | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const v = value as Record<string, unknown>;
  const check: DecisionCheck = {};
  if (typeof v.regex === 'string') check.regex = v.regex;
  if (typeof v.command === 'string') check.command = v.command;
  return check.regex !== undefined || check.command !== undefined ? check : undefined;
}

export async function loadDecisions(vaultRoot: string): Promise<DecisionNote[]> {
  const dir = KIND_DIRS.decision;
  const names = await readdir(join(vaultRoot, dir)).catch(() => [] as string[]);
  const notes: DecisionNote[] = [];
  for (const name of names.filter((n) => n.endsWith('.md')).sort()) {
    const raw = await readFile(join(vaultRoot, dir, name), 'utf8').catch(() => null);
    if (raw === null) continue;
    const { fm, bodyStart } = parseFrontmatter(raw);
    const stem = name.slice(0, -3);
    notes.push({
      stem,
      relPath: `${dir}/${name}`,
      title: frontmatterString(fm, 'title') ?? stem,
      status: frontmatterString(fm, 'status') ?? 'active',
      applies: frontmatterList(fm, 'applies'),
      check: readCheck(fm.check),
      supersededBy: frontmatterString(fm, 'superseded_by') ?? undefined,
      source: frontmatterString(fm, 'source') ?? undefined,
      body: raw.slice(bodyStart),
    });
  }
  return notes;
}

export function inForce(notes: DecisionNote[]): DecisionNote[] {
  return notes.filter((n) => !n.supersededBy && n.status !== 'superseded');
}

export function matchGlob(pattern: string, path: string): boolean {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i] as string;
    if (c === '*' && pattern[i + 1] === '*') {
      if (pattern[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 2;
      } else {
        re += '.*';
        i += 1;
      }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`).test(path);
}

function splitApplies(entry: string): { repo: string; glob?: string } {
  const i = entry.indexOf(':');
  return i < 0 ? { repo: entry } : { repo: entry.slice(0, i), glob: entry.slice(i + 1) };
}

export function appliesTo(note: DecisionNote, repo: string, paths: string[]): string[] | null {
  let matched: string[] | null = null;
  for (const entry of note.applies) {
    const { repo: r, glob } = splitApplies(entry);
    if (r !== repo) continue;
    if (!glob) return [];
    const hits = paths.filter((p) => matchGlob(glob, p));
    if (hits.length > 0) matched = [...new Set([...(matched ?? []), ...hits])];
  }
  return matched;
}

export async function listDecisions(
  vaultRoot: string,
  opts: { repo?: string; all?: boolean },
): Promise<DecisionListEntry[]> {
  const notes = await loadDecisions(vaultRoot);
  return (opts.all ? notes : inForce(notes))
    .filter((n) => !opts.repo || n.applies.some((a) => splitApplies(a).repo === opts.repo))
    .map((n) => ({
      decision: n.stem,
      title: n.title,
      status: n.status,
      applies: n.applies,
      ...(n.check ? { check: n.check } : {}),
      ...(n.supersededBy ? { superseded_by: n.supersededBy } : {}),
    }));
}
