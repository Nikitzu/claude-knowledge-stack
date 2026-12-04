---
area: decide
---

# Change: decide

## Why

Decisions made in a review vanish once the change merges, and the next agent change can quietly contradict them. plumb now checks every change against the user's locked decisions and offers to record new ones, but it only ever talks to metalmind through a CLI. This change adds that metalmind half: a `decision` note kind and `metalmind decide check | draft | save | list`, built against the contract in plumb's `specs/changes/decision-loop.md` (branch agent-decisions).

## Objective

A locked decision in the vault stops a change that contradicts it from passing silently, and a decision taken in review becomes a vault note in one click.

- User: the vault owner, solo, using plumb in repos that opted in.
- metalmind's answer can only add review. Missing data, a missing judge or any error is `unknown`, never `pass`.
- Nothing reaches the vault except `decide save`, which plumb calls only after the user's click or terminal yes.
- Success: a locked decision with a regex check, applied to a repo, turns a matching change into `status: fail` with the decision named; a plumb export pipes through `decide draft` and `decide save` into a stamped note under `Work/Decisions/`.

## Tech Stack

- TypeScript CLI (`cli/`): commander, vitest, Node >= 20. No new dependencies.
- Jev judge through the existing `judge/client.ts`, opt-in.
- Recall HTTP watcher for the semantic duplicate check (existing `findOverlappingNotes`).

## Commands

- Test: `cd cli && pnpm test`
- Typecheck: `cd cli && pnpm typecheck`
- Lint: `pnpm exec biome check cli/src`
- Try it: `echo '<check input>' | metalmind decide check`, `plumb export <unit> | metalmind decide draft`
- Contract fixtures: `~/Documents/plumb/internal/scenario/testdata/decide/`

## Contract

All JSON on stdin and stdout. Exit 0 with valid JSON on success; anything else is a failure on plumb's side.

```
decide check [--judge]
  in:  { claim, repo, head, paths: [string], diff: [{ path, removed: [string], added: [string] }] }
  out: { status: "pass"|"fail"|"unknown", summary, artifacts: [],
         findings: [{ decision, title, verdict: "conflict"|"pass"|"unknown", reason }] }
decide draft
  in:  { change_id, repo, branch, merge, intent, intent_state, paths, claims, waivers, overrides, decisions }
  out: { title, statement, why, applies: [string], status: "draft"|"locked", supersedes? }
decide save
  in:  { draft, source: "plumb:<repo>:<change-id>", mode: "create"|"update"|"supersede", target? }
  out: { saved: "<vault path>" } | { duplicate: "<vault path>" }
decide list [--repo <name>] [--all]
  out: [{ decision, title, status, applies, check?, superseded_by? }]
```

A decision note:

```yaml
kind: decision
type: decision
title: Plugins never get a shell
status: locked            # draft | locked; superseded once replaced
applies: ["plumb", "plumb:internal/hosts/**"]
check: { regex: "sh -c" } # or { command: no-shell } naming an entry in config
source: plumb:plumb:P01ee...
```

## Project Structure

- `cli/src/decide/notes.ts` → load decision notes, applies matching, supersede chain
- `cli/src/decide/check.ts` → deterministic checks, judge question, overall status
- `cli/src/decide/draft.ts` → export to draft, no I/O
- `cli/src/decide/save.ts` → duplicate check, create, update, supersede
- `cli/src/decide/*.test.ts` → temp vaults, stubbed judge and overlap search, the plumb fixtures' JSON shapes
- `cli/src/commands/decide.ts` → stdin, stdout and exit codes only
- `cli/src/scribe/scribe.ts` → `decision` kind and extra frontmatter on create
- `cli/src/config.ts` → `decide.commands` allowlist

## Code Style

```ts
// Any failure to decide is unknown: the claim stays open for a human.
export function overall(findings: Finding[]): CheckStatus {
  if (findings.some((f) => f.verdict === 'conflict')) return 'fail';
  if (findings.some((f) => f.verdict === 'unknown')) return 'unknown';
  return 'pass';
}
```

Pure functions in `decide/`, I/O at the edges, errors wrapped into findings rather than thrown past the command. Nothing on stdout but the JSON answer.

## Testing Strategy

- vitest unit tests per requirement, with a temp vault and injected judge, overlap search and command runner.
- Golden inputs taken from plumb's fixture shapes, so both sides agree on field names.
- No test needs plumb, the watcher, a Jev key or the real vault.

## Boundaries

- Always: treat every failure as unknown; write to the vault only from `decide save`; keep stdout to the JSON answer.
- Ask first: new dependencies; running anything not in `decide.commands`; changing the contract (it is shared with plumb).
- Never: return `pass` without evidence; run a command named only in a vault note; let `create_note` or `scribe create` set `status: locked`.

## Added

### Decision note kind
THE SYSTEM SHALL support a `decision` kind stored in `Work/Decisions/`, available to every scribe verb and the MCP note tools.

### Locked decisions gate
WHEN `decide check` runs THE SYSTEM SHALL consider only decision notes with `status: locked` that are not superseded.

### Applies matching
WHEN `decide check` runs THE SYSTEM SHALL apply a decision whose `applies` names the basename of the repo's git top level, either alone (every path) or as `repo:glob` matching at least one changed path.

### Regex check
WHERE a decision has `check.regex` THE SYSTEM SHALL report a conflict when any added line in a matching path matches it, and a pass otherwise.

### Command check
WHERE a decision has `check.command` naming an entry in `decide.commands` in the metalmind config THE SYSTEM SHALL run that entry in the repo top level with the check input on stdin, reporting exit 0 as pass and any other exit as a conflict.

### Unlisted command is unknown
IF `check.command` names no entry in `decide.commands`, THEN THE SYSTEM SHALL report that decision as unknown, saying which name is missing, and run nothing.

### Judge on request
WHERE `--judge` is passed and a decision has no check THE SYSTEM SHALL ask the Jev judge whether the change contradicts the decision, sending the decision and only the matching hunks capped in size, and report above 0.7 as conflict, below 0.3 as pass and between as unknown.

### No check, no judge
IF a decision has no check and the judge is not requested, unavailable, times out or has no key, THEN THE SYSTEM SHALL report that decision as unknown.

### Overall status
THE SYSTEM SHALL return `fail` when any finding is a conflict, `unknown` when any is unknown, and `pass` otherwise, including when no locked decision applies.

### Bad check input
IF `decide check` gets invalid JSON or a repo that is not a git work tree, THEN THE SYSTEM SHALL exit non-zero with the reason on stderr.

### Draft a record
WHEN `decide draft` reads a plumb export THE SYSTEM SHALL return a title and statement from the intent, a why from waiver reasons, override reasons and verified claims, applies from the repo plus the longest common path prefix, and status `draft`, writing nothing.

### Draft supersedes an override
WHEN the export has an override naming decisions THE SYSTEM SHALL set `supersedes` to the first decision named.

### Save creates a decision note
WHEN `decide save` runs with mode create and no duplicate THE SYSTEM SHALL create the note through scribe with the draft's title, statement and why as body, and `applies`, `check`, `status` and `source` as frontmatter, and return `{ saved }` with its vault-relative path.

### Save reports a duplicate
IF the Jev gate refuses the draft, or without the judge another decision note scores 0.8 or more on semantic similarity, THEN THE SYSTEM SHALL write nothing and return `{ duplicate }` with that note's vault-relative path.

### Save updates
WHEN `decide save` runs with mode update THE SYSTEM SHALL append the draft's statement and why to the target note, given as a stem or vault path, and return `{ saved }`.

### Save supersedes
WHEN `decide save` runs with mode supersede THE SYSTEM SHALL create the new decision note, skipping the target in the duplicate check, then mark the target superseded by it through the existing supersede chain.

### List decisions
WHEN `decide list` runs THE SYSTEM SHALL print the decision notes that are not superseded as JSON, filtered to one repo with `--repo`, and every decision note with `--all`.

### Lock only by save or hand
THE SYSTEM SHALL let `decide save` and hand edits set `status: locked`, and stamp notes from `create_note` and `scribe create` as active.

### Stamped rules know decision notes
WHEN metalmind stamps or re-stamps a host THE SYSTEM SHALL write vault and global rules that list `Work/Decisions/` and `metalmind decide`, and tell the agent never to set `status: locked` itself.

## Clarifications

- Folder: `Work/Decisions/` (user, 4 Dec 2026, option a).
- Checks: regex in the note, plus commands that the note names but only `decide.commands` in `~/.metalmind/config.json` defines (user, options a and b).
- Duplicates on save: the Jev gate when judging is on; otherwise a semantic score of 0.8 or more against another decision note (user, option b).
- Locking: only `decide save` or a hand edit sets `locked`; a lock can only add review (user, "this is ok").
- `repo` in check input is a path; match against the basename of its git top level. The draft input's `repo` is already that name (plumb, 4 Dec).
- Decision ids in findings are note stems; plumb treats them as opaque. `saved` and `duplicate` are vault-relative paths, as in plumb's fixture, and `save` accepts a target as a stem or a vault path (plumb).
- No force mode: after a duplicate the user updates, supersedes or edits the draft (plumb).
- `decisions` in the export are drafted by plumb itself; `decide draft` ignores them (plumb).
- The stamped rules describe decision notes without naming any review tool, because bundled templates name only metalmind's own commands. The next release delivers them: the first command after an upgrade re-stamps (user, 4 Dec 2026).
- A decision whose check runs and finds nothing passes without asking the judge: the check is the user's definition of the rule.
