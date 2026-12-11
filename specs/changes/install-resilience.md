---
area: install-resilience
---

# Change: install-resilience

## Why

Two install paths fail in ways a user cannot recover from without help. `init` aborts on a machine without Claude Code, though metalmind's vault, engine and recall work with Codex, Cursor or no agent host at all. And an engine upgrade wipes `~/.metalmind/engine` before installing the new version, so a failed install leaves recall with no engine; the 0.33 to 1.0 move already rolls back, but a later pin bump does not.

## Objective

`init` and `stamp` work on a machine with any set of hosts, including none: the vault, engine, watcher and recall always install, and host steps are skipped with a plain message. Every engine install or upgrade either finishes with a watcher that answers recall on the new engine, or leaves the previous engine in place and serving, and says which step failed.

Success: in clean scratch home folders with only Codex, only Cursor, and no host, `init` completes and recall finds a new note; a forced failure at each step of an engine upgrade leaves the previous engine answering recall.

## Tech Stack

TypeScript CLI in `cli/`. uv for the engine environment; `uv venv --relocatable` (checked with uv 0.13.14: a relocatable environment still runs its entry points after the folder is renamed). No new dependencies.

## Commands

- Build: `cd cli && pnpm build`
- Test: `cd cli && pnpm exec vitest run src/install`
- Full: `pnpm test`, `pnpm typecheck`, `pnpm lint`

## Project Structure

- `cli/src/install/prereqs.ts`: Claude Code moves from a blocking prerequisite to an informational line
- `cli/src/install/wizard.ts`: no host is a valid outcome; the config records the hosts chosen, possibly none
- `cli/src/config.ts`: `hosts` may be empty; a config with no `hosts` key still reads as `['claude']`
- `cli/src/install/vault-rag.ts`: staged install into `engine.next`, swap, keep `engine.prev`, restore
- `cli/src/commands/stamp.ts`, `cli/src/install/engine-migration.ts`: run the staged upgrade, check recall, roll back on failure
- `.github/workflows/clean-install.yml`: a no-host leg beside the existing Claude leg

## Code Style

Injected dependencies for anything that touches uv, the filesystem or the watcher, as `engine-migration.ts` already does, so each failure step is testable without a real install.

```ts
export type UpgradeStep = 'build' | 'swap' | 'watcher' | 'recall';
export type UpgradeResult =
  | { status: 'current' }
  | { status: 'upgraded'; from: string | null; to: string }
  | { status: 'rolled-back'; step: UpgradeStep; error: string };
```

## Testing Strategy

Vitest with injected deps for every failure step of the upgrade (build, swap, watcher, recall), asserting the previous engine is restored and the watcher restarted on it. Real-uv test in a scratch folder: build, swap, rename back, the restored engine still runs. Clean scratch HOME runs of the packed CLI for Codex-only, Cursor-only and no-host installs, ending in a recall hit for a new note. CI clean-install job gains a no-host leg.

## Boundaries

- Always: leave a working engine in `~/.metalmind/engine` at the end of every `init` and `stamp`; say which step failed and that the previous engine is still serving.
- Ask first: deleting `engine.prev` on any path other than a verified successful upgrade; changing the engine pin.
- Never: wipe or overwrite the working engine before the new one is built and checked; run host steps for a host that was not chosen.

## Added

### Claude Code is not required
WHEN `init` checks prerequisites THE SYSTEM SHALL report whether Claude Code is installed without failing when it is not.

### No host is a valid install
IF no host is chosen or detected, THEN THE SYSTEM SHALL install the vault, the engine and the watcher, record no hosts in the config, and say that no agent host was set up and how to add one later.

### Hosts may be empty
THE SYSTEM SHALL accept an empty `hosts` list in the config, and SHALL read a config with no `hosts` key as `['claude']`.

### Host steps only for chosen hosts
WHILE a host is not in the config THE SYSTEM SHALL skip that host's steps in `init` and `stamp` without error.

### Build beside the working engine
WHEN the engine is installed or upgraded THE SYSTEM SHALL build it in a relocatable environment at `~/.metalmind/engine.next` and check that it imports, before touching `~/.metalmind/engine`.

### Failed build leaves the engine alone
IF building or checking `engine.next` fails, THEN THE SYSTEM SHALL remove `engine.next`, leave `~/.metalmind/engine` unchanged, and say that the previous engine is still serving.

### Swap with a way back
WHEN the new engine is built and checked THE SYSTEM SHALL move the working engine to `engine.prev` and `engine.next` to `engine`, then restart the watcher.

### Roll back when recall fails
IF the restarted watcher does not answer a recall on the new engine within 2 minutes, THEN THE SYSTEM SHALL move `engine.prev` back to `engine`, restart the watcher on it, and report the failed step.

### Clean up after success
WHEN the watcher answers a recall on the new engine THE SYSTEM SHALL remove `engine.prev`.

### Leftovers from an interrupted upgrade
IF `engine.next` or `engine.prev` exists when an install starts, THEN THE SYSTEM SHALL restore `engine.prev` when `engine` is missing, and otherwise remove both leftovers before building.

## Clarifications

- Hosts: Codex-only, Cursor-only and no-host machines must all get a working vault, engine, watcher and recall (user via coordinator, 11 Dec 2026).
- Engine failures: roll back to the previous working engine and say so; never leave recall on a half-installed engine (user via coordinator, 11 Dec 2026; design approved by the user in this session).
- The 0.33 to 1.0 migration keeps its own rollback; this change covers every install after it.

## Success Criteria

- `init` completes in clean scratch homes with only Codex, only Cursor, and no host; a new note is found by recall in each.
- A forced failure at the build, swap, watcher and recall steps each leaves the previous engine answering recall, with the step named in the output.
- A successful upgrade leaves no `engine.next` or `engine.prev`.
- The clean-install CI job passes with and without a host.
