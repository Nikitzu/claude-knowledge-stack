import { relative } from 'node:path';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { judgeEnabled } from '../judge/client.js';
import { supersedeHint } from '../judge/overlap.js';
import { gateDraft, realGateDeps } from '../judge/scribe-gate.js';
import { dailyAdd, dailyNew } from '../scribe/daily.js';
import { findOverlappingNotes, formatOverlapWarning } from '../scribe/dedup.js';
import {
  resolveNotePath,
  type ScribeOpts,
  scribeArchive,
  scribeCreate,
  scribeDelete,
  scribePatch,
  scribeRename,
  scribeSupersede,
  scribeUpdate,
} from '../scribe/scribe.js';
import { type CreateGate, kindSchema, type ToolCtx, type ToolDef } from './tools.js';

const WRITE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false,
};

const date = z
  .string()
  .optional()
  .describe(
    'Required to touch a daily note for a day other than today: today, tomorrow, next-workday or YYYY-MM-DD',
  );
const dryRun = z.boolean().optional().describe('Report the change without writing');

function scribeCtx(ctx: ToolCtx): ScribeOpts {
  return { vaultRoot: ctx.config.vaultPath, now: ctx.now };
}

function gateFor(ctx: ToolCtx): CreateGate {
  if (ctx.gate) return ctx.gate;
  const { config } = ctx;
  return ({ draft, exclude, command, forced }) =>
    gateDraft({
      draft,
      exclude,
      ...realGateDeps({
        vaultRoot: config.vaultPath,
        httpEndpoint: config.recall.httpEndpoint,
        model: config.judge.model,
        command,
        forced,
        logContent: config.judge.logContent,
      }),
    });
}

const createNote: ToolDef = {
  name: 'create_note',
  description:
    'Create a note with stamped frontmatter in its kind folder, linked from the project MOC. Refuses when an existing note already covers it, unless force is set.',
  inputSchema: {
    kind: kindSchema,
    title: z.string().min(1),
    body: z.string(),
    project: z.string().optional(),
    tags: z.array(z.string()).optional(),
    code: z.array(z.string()).optional().describe('Code refs as repo#symbol'),
    slug: z.string().optional(),
    date,
    force: z.boolean().optional(),
    dry_run: dryRun,
  },
  annotations: { ...WRITE, title: 'Create a note' },
  handler: async (args, ctx) => {
    const { config } = ctx;
    const lines: string[] = [];
    const judged = judgeEnabled(config.judge) && args.kind !== 'daily';
    let supersedes: string[] = [];
    if (judged) {
      const gate = await gateFor(ctx)({
        draft: {
          title: args.title,
          body: args.body,
          kind: args.kind,
          project: args.project,
          tags: args.tags,
        },
        exclude: [],
        command: 'scribe-create',
        forced: args.force ?? false,
      });
      lines.push(...gate.lines);
      if (gate.refuse && !args.force) {
        throw new Error(
          `not created: ${gate.refuse} already covers this (set force to create anyway)`,
        );
      }
      if (gate.refuse) lines.push(`force: creating despite ${gate.refuse}`);
      supersedes = gate.supersedes;
    }
    const res = await scribeCreate(
      {
        kind: args.kind,
        title: args.title,
        body: args.body,
        project: args.project,
        tags: args.tags,
        code: args.code,
        slug: args.slug,
        date: args.date,
        dryRun: args.dry_run,
      },
      scribeCtx(ctx),
    );
    lines.unshift(`${args.dry_run ? 'would create' : 'created'} ${res.relPath}`);
    for (const old of supersedes) lines.push(supersedeHint(old, res.relPath));
    if (!judged && res.created && args.kind !== 'daily') {
      const overlaps = (
        await findOverlappingNotes({
          title: args.title,
          body: args.body,
          httpEndpoint: config.recall.httpEndpoint,
        })
      ).filter((h) => h.file !== res.relPath);
      if (overlaps.length > 0) lines.push(formatOverlapWarning(overlaps));
    }
    return lines.join('\n');
  },
};

const updateNote: ToolDef = {
  name: 'update_note',
  description: 'Append a body to an existing note and bump its updated date.',
  inputSchema: {
    note: z.string().min(1),
    body: z.string().min(1),
    code: z.array(z.string()).optional(),
    date,
    force: z.boolean().optional(),
    dry_run: dryRun,
  },
  annotations: { ...WRITE, title: 'Append to a note' },
  handler: async (args, ctx) => {
    const { config } = ctx;
    const lines: string[] = [];
    if (judgeEnabled(config.judge)) {
      const target = relative(config.vaultPath, resolveNotePath(args.note, config.vaultPath));
      const gate = await gateFor(ctx)({
        draft: { title: args.note, body: args.body },
        exclude: [target],
        command: 'scribe-update',
        forced: args.force ?? false,
      });
      lines.push(...gate.lines);
      if (gate.refuse && !args.force) {
        throw new Error(
          `not updated: ${gate.refuse} already covers this (set force to append anyway)`,
        );
      }
      for (const old of gate.supersedes) lines.push(supersedeHint(old, target));
    }
    const res = await scribeUpdate(args.note, args.body, scribeCtx(ctx), {
      date: args.date,
      dryRun: args.dry_run,
      code: args.code,
    });
    lines.unshift(
      `${args.dry_run ? 'would update' : 'updated'} ${relative(config.vaultPath, res.path)}`,
    );
    return lines.join('\n');
  },
};

const patchNote: ToolDef = {
  name: 'patch_note',
  description:
    'Edit a note in place: replace the body under a ## section heading, or find and replace text (in the frontmatter when frontmatter is set).',
  inputSchema: {
    note: z.string().min(1),
    section: z.string().optional(),
    body: z.string().optional(),
    find: z.string().optional(),
    replace: z.string().optional(),
    occurrence: z.number().int().positive().optional(),
    frontmatter: z.boolean().optional(),
    date,
    dry_run: dryRun,
  },
  annotations: { ...WRITE, title: 'Edit a note' },
  handler: async (args, ctx) => {
    const findMode = args.find !== undefined || args.replace !== undefined;
    if (!findMode && !args.section) throw new Error('pass section with body, or find with replace');
    if (!findMode && !args.body?.trim()) throw new Error('section needs a non-empty body');
    const res = await scribePatch(
      args.note,
      {
        section: args.section,
        body: args.body,
        find: args.find,
        replace: args.replace,
        occurrence: args.occurrence,
        frontmatter: args.frontmatter,
        date: args.date,
        dryRun: args.dry_run,
      },
      scribeCtx(ctx),
    );
    return `${args.dry_run ? 'would patch' : 'patched'} ${relative(ctx.config.vaultPath, res.path)}`;
  },
};

const supersedeNote: ToolDef = {
  name: 'supersede_note',
  description:
    'Mark old_note as replaced by new_note. Recall then ranks the old note lower and points at the new one.',
  inputSchema: {
    old_note: z.string().min(1),
    new_note: z.string().min(1),
    force: z.boolean().optional().describe('Re-point a note that is already superseded'),
    date,
    dry_run: dryRun,
  },
  annotations: { ...WRITE, title: 'Supersede a note' },
  handler: async (args, ctx) => {
    const res = await scribeSupersede(args.old_note, args.new_note, scribeCtx(ctx), {
      force: args.force,
      date: args.date,
      dryRun: args.dry_run,
    });
    return `${args.dry_run ? 'would supersede' : 'superseded'} ${res.oldStem} with ${res.newStem}`;
  },
};

const archiveNote: ToolDef = {
  name: 'archive_note',
  description: 'Move a note under Archive/ and rewrite wikilinks that point at it.',
  inputSchema: { note: z.string().min(1), date, dry_run: dryRun },
  annotations: { ...WRITE, title: 'Archive a note' },
  handler: async (args, ctx) => {
    const res = await scribeArchive(args.note, scribeCtx(ctx), {
      date: args.date,
      dryRun: args.dry_run,
    });
    const root = ctx.config.vaultPath;
    return `${args.dry_run ? 'would archive' : 'archived'} ${relative(root, res.path)} to ${relative(root, res.to)} (${res.backlinksRewritten} wikilinks rewritten)`;
  },
};

const renameNote: ToolDef = {
  name: 'rename_note',
  description:
    'Rename a note (a bare slug keeps its folder) and rewrite backlinks across the vault.',
  inputSchema: { from: z.string().min(1), to: z.string().min(1), date, dry_run: dryRun },
  annotations: { ...WRITE, title: 'Rename a note' },
  handler: async (args, ctx) => {
    const res = await scribeRename(args.from, args.to, scribeCtx(ctx), {
      date: args.date,
      dryRun: args.dry_run,
    });
    return `${args.dry_run ? 'would rename' : 'renamed'} ${res.from} to ${res.to} (${res.backlinksRewritten} backlinks in ${res.filesTouched.length} files)`;
  },
};

const deleteNote: ToolDef = {
  name: 'delete_note',
  description:
    'Delete a note. By default it moves to the vault .trash folder; hard removes the file.',
  inputSchema: { note: z.string().min(1), hard: z.boolean().optional(), date, dry_run: dryRun },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    openWorldHint: false,
    title: 'Delete a note',
  },
  handler: async (args, ctx) => {
    const res = await scribeDelete(args.note, scribeCtx(ctx), {
      hard: args.hard,
      date: args.date,
      dryRun: args.dry_run,
    });
    const rel = relative(ctx.config.vaultPath, res.path);
    if (args.hard) return `${args.dry_run ? 'would hard-delete' : 'hard-deleted'} ${rel}`;
    return `${args.dry_run ? 'would move' : 'moved'} ${rel} to the vault trash`;
  },
};

const addActionItem: ToolDef = {
  name: 'add_action_item',
  description:
    "Add an unchecked task under ## Action Items in a day's daily note (today by default).",
  inputSchema: {
    item: z.string().min(1),
    date: z.string().optional().describe('today, tomorrow, next-workday or YYYY-MM-DD'),
    dry_run: dryRun,
  },
  annotations: { ...WRITE, title: 'Add an action item' },
  handler: async (args, ctx) => {
    const res = await dailyAdd(
      args.item,
      { date: args.date, dryRun: args.dry_run },
      scribeCtx(ctx),
    );
    if (args.dry_run) return `would add to ${res.relPath}`;
    return `${res.created ? 'created and added to' : 'added to'} ${res.relPath}`;
  },
};

const newDailyNote: ToolDef = {
  name: 'new_daily_note',
  description:
    "Create a day's daily note (today by default), optionally carrying unchecked items from another day's note.",
  inputSchema: {
    date: z.string().optional().describe('today, tomorrow, next-workday or YYYY-MM-DD'),
    from: z.string().optional().describe('Day to carry open items from, same formats as date'),
    dry_run: dryRun,
  },
  annotations: { ...WRITE, title: 'Create a daily note' },
  handler: async (args, ctx) => {
    const res = await dailyNew(
      { date: args.date, from: args.from, dryRun: args.dry_run },
      scribeCtx(ctx),
    );
    const carried =
      res.carried > 0 ? ` (carried ${res.carried} open item${res.carried === 1 ? '' : 's'})` : '';
    return `${args.dry_run ? 'would create' : 'created'} ${res.relPath}${carried}`;
  },
};

export const WRITE_TOOLS: ToolDef[] = [
  createNote,
  updateNote,
  patchNote,
  supersedeNote,
  archiveNote,
  renameNote,
  deleteNote,
  addActionItem,
  newDailyNote,
];
