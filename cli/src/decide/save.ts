import { sep } from 'node:path';
import { scribeCreate } from '../scribe/scribe.js';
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

export async function decideSave(input: SaveInput, deps: SaveDeps): Promise<SaveResult> {
  assertDraft(input.draft);
  if (input.mode !== 'create') throw new Error(`mode ${input.mode} is not supported yet`);
  const duplicate = await deps.duplicateOf(input.draft, []);
  if (duplicate) return { duplicate };
  return { saved: await createDecision(input, deps) };
}
