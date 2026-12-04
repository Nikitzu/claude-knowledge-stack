import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { recall as recallFn } from '../backends/recall.js';
import { listRecentNotes } from '../backends/vault-browse.js';
import type { Config } from '../config.js';
import { judgeEnabled } from '../judge/client.js';
import { JUDGED_FETCH_K } from '../judge/rerank.js';
import type { Draft, GateResult } from '../judge/scribe-gate.js';
import { makeTapJudgeHook } from '../judge/tap-hook.js';
import { KIND_DIRS, type ScribeKind, scribeList, scribeShow } from '../scribe/scribe.js';

export type CreateGate = (opts: {
  draft: Draft;
  exclude: string[];
  command: 'scribe-create' | 'scribe-update';
  forced: boolean;
}) => Promise<GateResult>;

export interface ToolCtx {
  config: Config;
  recall: typeof recallFn;
  gate?: CreateGate;
  now?: () => Date;
}

type Shape = z.ZodRawShape;

export interface ToolDef<S extends Shape = Shape> {
  name: string;
  description: string;
  inputSchema: S;
  annotations: ToolAnnotations;
  handler: (args: z.infer<z.ZodObject<S>>, ctx: ToolCtx) => Promise<string>;
}

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };

export const kindSchema = z.enum(Object.keys(KIND_DIRS) as [ScribeKind, ...ScribeKind[]]);

const recallTool: ToolDef<{
  query: z.ZodString;
  depth: z.ZodOptional<z.ZodEnum<['fast', 'deep', 'expand']>>;
  k: z.ZodOptional<z.ZodNumber>;
}> = {
  name: 'recall',
  description:
    'Search the vault by meaning and keywords. depth: fast (hits), deep (hits plus notes linked to the top hit), expand (hits plus wikilinked context).',
  inputSchema: {
    query: z.string().min(1),
    depth: z.enum(['fast', 'deep', 'expand']).optional(),
    k: z.number().int().positive().max(25).optional(),
  },
  annotations: { ...READ_ONLY, title: 'Recall from the vault' },
  handler: async (args, ctx) => {
    const { config } = ctx;
    const tier = args.depth ?? config.recall.defaultTier;
    const k = args.k ?? 5;
    const judged = judgeEnabled(config.judge) && tier !== 'expand';
    const res = await ctx.recall({
      vaultPath: config.vaultPath,
      query: args.query,
      tier,
      k: judged ? Math.max(k, JUDGED_FETCH_K) : k,
      judgeHits: judged ? makeTapJudgeHook(config, args.query, k) : undefined,
      compact: true,
      forgeGroups: config.forge.groups,
      httpEndpoint: config.recall.httpEndpoint,
    });
    const fallback =
      res.transport === 'stdio'
        ? '\n(the metalmind watcher was unreachable, so the slower stdio fallback answered)'
        : '';
    return `${res.text}${fallback}`;
  },
};

const readNoteTool: ToolDef<{ note: z.ZodString }> = {
  name: 'read_note',
  description: 'Return the full text of a note, by vault-relative path or kind:slug.',
  inputSchema: { note: z.string().min(1) },
  annotations: { ...READ_ONLY, title: 'Read a note' },
  handler: (args, ctx) => scribeShow(args.note, { vaultRoot: ctx.config.vaultPath }),
};

const listNotesTool: ToolDef<{
  kind: z.ZodOptional<typeof kindSchema>;
  project: z.ZodOptional<z.ZodString>;
  recent: z.ZodOptional<z.ZodNumber>;
  limit: z.ZodOptional<z.ZodNumber>;
}> = {
  name: 'list_notes',
  description:
    'List notes filtered by kind and project, or the N most recently modified notes when recent is set.',
  inputSchema: {
    kind: kindSchema.optional(),
    project: z.string().optional(),
    recent: z.number().int().positive().max(100).optional(),
    limit: z.number().int().positive().max(500).optional(),
  },
  annotations: { ...READ_ONLY, title: 'List notes' },
  handler: async (args, ctx) => {
    const vaultRoot = ctx.config.vaultPath;
    if (args.recent !== undefined) {
      const notes = await listRecentNotes(vaultRoot, args.recent);
      return notes
        .map(
          (n) => `${new Date(n.modifiedMs).toISOString().slice(0, 10)}  ${n.relPath}  ${n.title}`,
        )
        .join('\n');
    }
    const entries = await scribeList({ vaultRoot }, { kind: args.kind, project: args.project });
    const limit = args.limit ?? 100;
    const lines = entries
      .slice(0, limit)
      .map((e) => `${e.relPath}  ${e.title ?? ''}${e.status ? `  [${e.status}]` : ''}`);
    if (entries.length > limit)
      lines.push(`(${entries.length - limit} more; narrow by kind or project)`);
    return lines.join('\n') || 'no notes match';
  },
};

export const READ_TOOLS: ToolDef[] = [
  recallTool,
  readNoteTool,
  listNotesTool,
] as unknown as ToolDef[];

export async function runTool(def: ToolDef, args: unknown, ctx: ToolCtx): Promise<CallToolResult> {
  try {
    const text = await def.handler(args as never, ctx);
    return { content: [{ type: 'text', text }] };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { content: [{ type: 'text', text: message }], isError: true };
  }
}
