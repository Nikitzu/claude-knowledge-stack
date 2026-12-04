# decide: tasks

Change: `specs/changes/decide.md`. Pure functions in `cli/src/decide/` (notes, check, draft, save) behind one thin `commands/decide.ts` that only parses stdin, prints JSON and sets the exit code. Every external call (git, judge, overlap search, command runner) is injected so tests need no network or real vault.

## Contracts

```ts
// cli/src/decide/notes.ts
export interface DecisionCheck { regex?: string; command?: string }
export interface DecisionNote {
  stem: string; relPath: string; title: string;
  status: string;              // draft | locked | superseded | active
  applies: string[];           // "repo" or "repo:glob"
  check?: DecisionCheck;
  supersededBy?: string;
  source?: string;
}
export async function loadDecisions(vaultRoot: string): Promise<DecisionNote[]>;
export function inForce(notes: DecisionNote[]): DecisionNote[];           // not superseded
export function appliesTo(note: DecisionNote, repo: string, paths: string[]): string[] | null;
// null = does not apply; [] = applies to the whole repo; else the matching paths
export function matchGlob(pattern: string, path: string): boolean;        // *, ?, ** like plumb's rules.Match

// cli/src/decide/check.ts
export interface CheckInput { claim?: unknown; repo: string; head?: string; paths: string[];
  diff: Array<{ path: string; removed: string[]; added: string[] }> }
export interface Finding { decision: string; title: string; verdict: 'conflict' | 'pass' | 'unknown'; reason: string }
export interface CheckOutput { status: 'pass' | 'fail' | 'unknown'; summary: string; artifacts: string[]; findings: Finding[] }
export interface CheckDeps {
  vaultRoot: string;
  repoTop: (repoPath: string) => Promise<string>;                        // git toplevel path; the repo name is its basename; throws outside a work tree
  commands: Record<string, string[]>;                                    // config.decide.commands
  runCommand: (argv: string[], cwd: string, stdin: string) => Promise<{ code: number | null; timedOut: boolean }>;
  judge?: (decision: DecisionNote, hunks: CheckInput['diff']) => Promise<number | null>; // noul probability, null = unjudged
}
export async function decideCheck(input: CheckInput, deps: CheckDeps): Promise<CheckOutput>;

// cli/src/decide/draft.ts
export interface Draft { title: string; statement: string; why: string; applies: string[];
  status: 'draft' | 'locked'; supersedes?: string; check?: DecisionCheck }
export function decideDraft(exported: PlumbExport): Draft;

// cli/src/decide/save.ts
export interface SaveInput { draft: Draft; source: string; mode: 'create' | 'update' | 'supersede'; target?: string }
export interface SaveDeps { vaultRoot: string; now?: () => Date;
  duplicateOf: (draft: Draft, exclude: string[]) => Promise<string | null> } // vault-relative path or null
export async function decideSave(input: SaveInput, deps: SaveDeps): Promise<{ saved: string } | { duplicate: string }>;
```

`decide.commands` in config: `{ "decide": { "commands": { "no-shell": ["sh", "scripts/no-shell.sh"] } } }`; the key is optional, read as `config.decide?.commands ?? {}`.

## Phase 1: the note kind

- [x] **1. decision kind, frontmatter objects, command allowlist**
  - Covers: Decision note kind, Lock only by save or hand
  - Acceptance: `scribe create --kind decision` writes `Work/Decisions/<slug>.md` stamped `status: active`; `kindFromFolder('Work/Decisions/x.md')` is `decision`; `buildFrontmatter` writes a plain object as a JSON flow mapping that `parseFrontmatter` reads back; `scribeCreate` accepts `extra` fields that override `status` only when the caller is `decide save` (the CLI and MCP paths never pass it); config parses with and without `decide.commands` (optional; readers default it to `{}`).
  - Verify: `cd cli && pnpm test src/decide/kind.test.ts`
  - Files: `cli/src/scribe/scribe.ts`, `cli/src/config.ts`, `cli/src/decide/kind.test.ts`

## Phase 2: check and list

- [x] **2. load decisions, applies matching, decide list**
  - Covers: Locked decisions gate, Applies matching, List decisions
  - Acceptance: in a temp vault, `loadDecisions` reads every `Work/Decisions/*.md`; `inForce` drops superseded notes; `appliesTo` returns null for another repo, [] for a bare repo entry, the matching paths for `repo:glob` and null when no path matches; `metalmind decide list` prints in-force notes as JSON, `--repo` filters, `--all` includes superseded.
  - Verify: `cd cli && pnpm test src/decide/notes.test.ts src/commands/decide.test.ts`
  - Files: `cli/src/decide/notes.ts`, `cli/src/decide/notes.test.ts`, `cli/src/commands/decide.ts`, `cli/src/commands/decide.test.ts`, `cli/src/cli.ts`

- [x] **3. decide check with regex checks**
  - Covers: Locked decisions gate, Regex check, Overall status, Bad check input
  - Acceptance: only locked, in-force, applying decisions produce findings; a regex hit on an added line of a matching path is a conflict naming the path, no hit is a pass; status is fail, unknown or pass by the rule, and pass with an empty findings list when nothing applies; invalid JSON or a repo outside a git work tree exits 1 with the reason on stderr and nothing on stdout.
  - Verify: `cd cli && pnpm test src/decide/check.test.ts src/commands/decide.test.ts`
  - Files: `cli/src/decide/check.ts`, `cli/src/decide/check.test.ts`, `cli/src/commands/decide.ts`, `cli/src/commands/decide.test.ts`

- [x] **4. command checks from the allowlist**
  - Covers: Command check, Unlisted command is unknown
  - Acceptance: a check naming a listed command runs it in the repo top level with the check input on stdin; exit 0 is pass, non-zero is conflict, a timeout or spawn failure is unknown; an unlisted name is unknown with the name in the reason and the runner is never called.
  - Verify: `cd cli && pnpm test src/decide/check.test.ts`
  - Files: `cli/src/decide/check.ts`, `cli/src/decide/check.test.ts`, `cli/src/commands/decide.ts`

- [x] **5. judge on request**
  - Covers: Judge on request, No check, no judge
  - Acceptance: with `--judge`, a decision without a check gets one noul question with the decision and only its matching hunks, capped at the judge's state cap; 0.71 is conflict, 0.29 pass, 0.5 unknown; a null answer (no key, offline, timeout) and a run without `--judge` are unknown; a decision with a check never reaches the judge.
  - Verify: `cd cli && pnpm test src/decide/check.test.ts`
  - Files: `cli/src/decide/check.ts`, `cli/src/decide/judge.ts`, `cli/src/decide/check.test.ts`, `cli/src/commands/decide.ts`

Checkpoint: `pnpm build`, then pipe a check input shaped like plumb's fixtures into `node dist/cli.js decide check` against a temp vault (`METALMIND_CONFIG`-free: a temp HOME) and read a fail with the decision named.

## Phase 3: draft and save

- [x] **6. decide draft**
  - Covers: Draft a record, Draft supersedes an override
  - Acceptance: from a plumb export, title is the intent's first sentence capped at 80 characters, statement the intent, why lists waiver reasons, override reasons and verified claims, applies is the repo plus `repo:<prefix>/**` when every path shares a directory prefix, status draft; an override naming decisions sets supersedes to the first; nothing is written.
  - Verify: `cd cli && pnpm test src/decide/draft.test.ts src/commands/decide.test.ts`
  - Files: `cli/src/decide/draft.ts`, `cli/src/decide/draft.test.ts`, `cli/src/commands/decide.ts`

- [x] **7. decide save: create and duplicate**
  - Covers: Save creates a decision note, Save reports a duplicate
  - Acceptance: mode create writes `Work/Decisions/<slug>.md` with kind decision, the draft's status, applies, check and source, body sections Decision and Why, and returns `{ saved }`; a duplicate from the injected check writes nothing and returns `{ duplicate }`; the real duplicate check uses the Jev gate when judging is on, else a 0.8 semantic score restricted to `Work/Decisions/`.
  - Verify: `cd cli && pnpm test src/decide/save.test.ts src/commands/decide.test.ts`
  - Files: `cli/src/decide/save.ts`, `cli/src/decide/save.test.ts`, `cli/src/commands/decide.ts`

- [x] **8. decide save: update and supersede**
  - Covers: Save updates, Save supersedes
  - Acceptance: mode update appends statement and why to the target given as a stem or a vault path; mode supersede creates the new note with the target excluded from the duplicate check, then the target carries `superseded_by` and `status: superseded` and the new note `supersedes`.
  - Verify: `cd cli && pnpm test src/decide/save.test.ts`
  - Files: `cli/src/decide/save.ts`, `cli/src/decide/save.test.ts`

Checkpoint: `plumb export`-shaped JSON through `node dist/cli.js decide draft | node dist/cli.js decide save` (wrapped with source and mode) into a temp vault, then `decide check` sees the new note once it is locked.

## Phase 4: docs

- [x] **9. Docs and changelog**
  - Covers: (documents every requirement above)
  - Acceptance: README and `docs/cookbook.md` describe decision notes, the four commands, the allowlist and the judge flag; CHANGELOG Unreleased entry; no em dashes.
  - Verify: `rg -n "decide check|Work/Decisions" README.md docs/cookbook.md CHANGELOG.md`
  - Files: `README.md`, `docs/cookbook.md`, `CHANGELOG.md`

- [x] **10. Stamped rules know decision notes**
  - Covers: Stamped rules know decision notes
  - Acceptance: the vault block, the global managed block and the metalmind-cli skill list `Work/Decisions/` and `metalmind decide`; the vault block tells the agent never to lock a decision; no review tool is named.
  - Verify: `cd cli && pnpm test src/decide/templates.test.ts`
  - Files: `cli/templates/vault/CLAUDE.md.block.template`, `cli/templates/.shared/managed-block-body.md`, `cli/templates/claude/skills/metalmind-cli/SKILL.md`, `cli/src/decide/templates.test.ts`
