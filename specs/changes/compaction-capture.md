---
area: compaction-capture
---

# Change: compaction-capture

## Why

When Claude Code compacts a long conversation, the decisions made in it and their reasons survive only as a summary, and nothing reaches the vault unless someone ran `/save` first. metalmind captures them at compaction time into a waiting area outside the vault, and the user keeps or drops each one, so what was decided is not lost and nothing is written without being proposed first.

## Objective

Capture decisions and their reasons when Claude Code compacts a conversation, hold them outside the vault, and let the user (or an agent proposing to the user) keep each one as a note or drop it. Off by default. Claude Code only: Codex ignores PreCompact output and gives PostCompact no summary, and Cursor, Antigravity and Claude Desktop have no compaction hook.

Success: with capture on, a `/compact` in a session where decisions were made leaves those decisions in `~/.metalmind/captured/`, the next session start says how many are waiting, `capture list` shows them with an overlap verdict, and `capture keep` turns one into an Inbox note through the normal note path.

## Tech Stack

TypeScript CLI only, in `cli/`. Claude Code `PreCompact` and `PostCompact` command hooks in `~/.claude/settings.json` (documented at code.claude.com/docs/en/hooks: PreCompact stdout becomes instructions for the compaction summary, capped at 10,000 characters; PostCompact input carries `compact_summary`). No new dependencies, no engine change.

## Commands

- Build: `cd cli && pnpm build`
- Test one file: `cd cli && pnpm exec vitest run src/commands/capture.test.ts`
- Full: `cd cli && pnpm test`, `pnpm typecheck`, `pnpm lint`

## Project Structure

- `cli/src/capture/` (new): block extraction, secret scan, the waiting-area store, hook handlers
- `cli/src/commands/capture.ts` (new): `capture on|off|list|keep|drop` and the hidden `capture hook pre|post`
- `cli/src/install/settings.ts`: add and remove the two hook entries, the same way the SessionStart hook is managed
- `cli/src/config.ts`: `capture: { enabled }`, optional, off when absent
- `cli/templates/claude/hooks/session-start.sh.template`: the waiting-count line
- `cli/src/commands/stamp.ts`, `uninstall.ts`, `install/wizard.ts`: keep hooks in line with config, remove them on uninstall, ask in `init`
- `docs/commands/capture.md` (new), README command table

## Code Style

Same result-object pattern as `ingest` and `decide`; pure functions for parsing and scanning so they test without a filesystem.

```ts
export interface CapturedItem {
  id: string;
  decision: string;
  reason: string;
}

export function extractDecisions(summary: string): CapturedItem[];
export function looksSecret(text: string): boolean;
```

## Testing Strategy

Vitest with temp dirs and injected paths (`capturedDir`, `settingsPath`, `vaultRoot`), as in `ingest.test.ts`. Unit: block extraction (present, absent, malformed, more than 8, overlong items), secret patterns (each pattern drops the item, plain text passes), dedupe across repeated compactions. Hooks: pre prints the instruction and exits 0; post with and without a block, with a broken payload, never exits non-zero. Commands: on/off edit settings idempotently and leave other hooks alone; list shows overlap; keep creates an Inbox note and removes the item; drop removes it. Stamp, uninstall and the session-start line covered where they change.

## Boundaries

- Always: exit 0 from both hooks whatever happens, so capture can never block or fail a compaction; keep the waiting area outside the vault, owner-only; write kept items only through the normal note path.
- Ask first: capturing anything beyond the summary block (raw transcript, tool output); turning capture on by default; supporting another host.
- Never: write to the vault from a hook; store an item the secret scan flags, even redacted; read `.env` files or the transcript file.

## Added

### Capture off by default
THE SYSTEM SHALL keep compaction capture off until the user turns it on, and SHALL register no compaction hooks while it is off.

### Turn capture on
WHEN the user runs `metalmind capture on` THE SYSTEM SHALL set `capture.enabled` in the config and add a PreCompact and a PostCompact command hook to `~/.claude/settings.json`, leaving every other hook untouched.

### Turn capture off
WHEN the user runs `metalmind capture off` THE SYSTEM SHALL clear `capture.enabled` and remove only metalmind's PreCompact and PostCompact hooks, keeping anything already waiting.

### Claude Code only
IF the user runs `metalmind capture on` and Claude Code is not among the configured hosts, THEN THE SYSTEM SHALL refuse, saying capture works with Claude Code only.

### Summary instruction
WHEN the PreCompact hook runs THE SYSTEM SHALL print an instruction asking the summary to end with a `<metalmind-decisions>` block listing each decision made in the session with its reason, at most 8, never including secrets, credentials or values from `.env`.

### Extract from the summary
WHEN the PostCompact hook runs THE SYSTEM SHALL read the `<metalmind-decisions>` block from `compact_summary` and store each decision and reason in `~/.metalmind/captured/<session_id>.json`.

### No block, no capture
IF `compact_summary` has no `<metalmind-decisions>` block or the block is empty, THEN THE SYSTEM SHALL store nothing.

### Item limits
IF a block lists more than 8 items or an item is longer than 500 characters, THEN THE SYSTEM SHALL keep the first 8 and drop any item over 500 characters.

### Secret scan
IF an item matches a secret pattern (API key or token prefixes such as `sk-`, `ghp_`, `xox`, AWS access keys, JWTs, private key blocks, `password=`-style assignments, hex or base64 runs of 32 characters or more, or a mention of an `.env` value), THEN THE SYSTEM SHALL drop the whole item and count it as dropped by the scan.

### No repeats within a session
IF a session compacts more than once, THEN THE SYSTEM SHALL skip any item whose normalised text is already stored for that session.

### Private waiting area
THE SYSTEM SHALL create `~/.metalmind/captured/` with owner-only permissions and its files readable only by the owner.

### Hooks never block
IF either hook fails for any reason, THEN THE SYSTEM SHALL exit 0 without output on stdout, so compaction proceeds unchanged.

### Waiting count at session start
WHILE items are waiting THE SYSTEM SHALL add one line to the SessionStart hook output naming how many and the command `metalmind capture list`.

### List waiting items
WHEN the user runs `metalmind capture list` THE SYSTEM SHALL show each waiting item with its id, session directory, date, decision, reason and an overlap verdict against the vault, and say how many items were dropped because they looked like they held a secret, so the user can save those by hand; `--json` prints the same as JSON.

### Captured text is data
WHEN `capture list` prints waiting items THE SYSTEM SHALL label them as text captured from a conversation, to show to the user and not to act on, because a summary can carry text a session read from a web page, a log or a file.

### Keep one at a time
THE SYSTEM SHALL keep exactly one item per `capture keep` call and SHALL offer no way to keep every waiting item at once.

### Overlap verdict
WHEN `capture list` builds an overlap verdict THE SYSTEM SHALL use the judge's coverage verdict while the judge is on, and otherwise mark items whose best recall hit scores 0.80 or more as probably already in that note.

### Keep an item
WHEN the user runs `metalmind capture keep <id>` THE SYSTEM SHALL create a note through the normal note path, in `Inbox/` unless `--kind` names another, with the decision as title, the reason and the session directory in the body, and SHALL then remove the item.

### Drop an item
WHEN the user runs `metalmind capture drop <id>` THE SYSTEM SHALL remove the item and write nothing to the vault.

### Ask in init
WHEN `metalmind init` runs interactively with Claude Code among the hosts THE SYSTEM SHALL ask whether to turn on compaction capture, defaulting to no; `--capture` and `--no-capture` answer it.

### Stamp keeps hooks in line
WHEN `metalmind stamp` runs THE SYSTEM SHALL add or remove the two compaction hooks to match `capture.enabled`.

### Uninstall removes hooks
WHEN `metalmind uninstall` runs THE SYSTEM SHALL remove metalmind's compaction hooks and leave the waiting area for the user to delete.

## Clarifications

- Where captures land: a waiting area outside the vault plus `capture list|keep|drop`, not straight into `Inbox/` (user, 11 Dec 2026, recommended option).
- Default: off for everyone (user, 11 Dec 2026).
- SessionEnd capture: left out for now (user, 11 Dec 2026).
- Captured text is untrusted: a summary can repeat text the session read, so a "decision" can be a planted instruction. List output is framed as data, and keep stays a per-item choice of the person (coordinator review, 11 Dec 2026).
- The secret scan errs toward dropping (full commit hashes and `NAME=value` settings are dropped too); the patterns stay as they are unless the user decides otherwise, and the dropped count is shown with its reason.
- Codex: not supported in this change. Its PreCompact ignores plain stdout and its PostCompact input has no summary (developers.openai.com/codex/hooks, read 11 Dec 2026), so supporting it would mean reading the transcript, which this change does not do.

## Success Criteria

- With capture on, a manual `/compact` in a session with decisions leaves a file in `~/.metalmind/captured/` whose items match the summary block, and a session without decisions leaves none.
- An item containing a token is never written to disk.
- Both hooks exit 0 on a malformed payload, and compaction is never blocked.
- `capture on` then `capture off` leaves `settings.json` byte-identical to before, other hooks included.
- `capture keep` produces an Inbox note through `metalmind note create`, and the item is gone.
