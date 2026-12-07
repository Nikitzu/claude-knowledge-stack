import { access } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import {
  KIND_DIRS,
  resolveNotePath,
  scribeCreate,
  scribeSupersede,
  scribeUpdate,
} from '../scribe/scribe.js';
import type { Draft } from './draft.js';

export interface SaveInput {
  draft: Draft;
  source: string;
  mode: 'create' | 'update' | 'supersede';
  target?: string;
}

export interface SaveDeps {
  vaultRoot: string;
  now?: () => Date;
  duplicateOf: (draft: Draft, exclude: string[]) => Promise<string | null>;
}

export type SaveResult = { saved: string } | { duplicate: string };

function assertDraft(draft: Draft): void {
  if (!draft || typeof draft.title !== 'string' || !draft.title.trim()) {
    throw new Error('draft needs a title');
  }
  if (draft.status !== 'draft' && draft.status !== 'locked') {
    throw new Error(`draft status must be draft or locked, got ${String(draft.status)}`);
  }
  if (!Array.isArray(draft.applies)) throw new Error('draft needs applies (array)');
}

export function decisionBody(draft: Draft): string {
  return `## Decision\n\n${draft.statement.trim()}\n\n## Why\n\n${draft.why.trim() || 'No reason recorded.'}\n`;
}

export const isDecisionPath = (path: string): boolean => path.startsWith(`${KIND_DIRS.decision}/`);

function vaultPath(relPath: string): string {
  return relPath.split(sep).join('/');
}

async function createDecision(input: SaveInput, deps: SaveDeps): Promise<string> {
  const { draft } = input;
  const project = draft.applies[0]?.split(':')[0];
  const res = await scribeCreate(
    {
      kind: 'decision',
      title: draft.title.trim(),
      body: decisionBody(draft),
      project,
      extra: {
        status: draft.status,
        applies: draft.applies,
        check: draft.check,
        source: input.source,
      },
    },
    { vaultRoot: deps.vaultRoot, now: deps.now },
  );
  return vaultPath(res.relPath);
}

async function resolveTarget(target: string | undefined, vaultRoot: string): Promise<string> {
  if (!target?.trim()) throw new Error('update and supersede need a target');
  const isStem = !target.includes('/') && !target.endsWith('.md') && !target.includes(':');
  const abs = resolveNotePath(isStem ? `decision:${target}` : target, vaultRoot);
  await access(abs).catch(() => {
    throw new Error(`target note not found: ${target}`);
  });
  const path = vaultPath(relative(vaultRoot, abs));
  if (!isDecisionPath(path)) {
    throw new Error(`target is not a decision note (${KIND_DIRS.decision}/): ${path}`);
  }
  return path;
}

export async function decideSave(input: SaveInput, deps: SaveDeps): Promise<SaveResult> {
  assertDraft(input.draft);
  const ctx = { vaultRoot: deps.vaultRoot, now: deps.now };
  switch (input.mode) {
    case 'create': {
      const duplicate = await deps.duplicateOf(input.draft, []);
      if (duplicate) return { duplicate };
      return { saved: await createDecision(input, deps) };
    }
    case 'update': {
      const target = await resolveTarget(input.target, deps.vaultRoot);
      const { statement, why } = input.draft;
      const addition = `${statement.trim()}${why.trim() ? `\n\n${why.trim()}` : ''}\n\nSource: ${input.source}`;
      await scribeUpdate(target, addition, ctx);
      return { saved: target };
    }
    case 'supersede': {
      const target = await resolveTarget(input.target, deps.vaultRoot);
      const duplicate = await deps.duplicateOf(input.draft, [target]);
      if (duplicate) return { duplicate };
      const saved = await createDecision(input, deps);
      await scribeSupersede(target, saved, ctx, { force: true });
      return { saved };
    }
    default:
      throw new Error(`mode must be create, update or supersede, got ${String(input.mode)}`);
  }
}
