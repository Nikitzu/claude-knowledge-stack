---
area: engine
---

# Change: engine-from-pypi

## Why

The retrieval engine exists twice. metalmind bundles its own copy, `metalmind-vault-rag` 0.11.1, inside the npm package. A separate copy, `metamind-vault-rag`, lives in Nikitzu/metamind-vault-rag and is published on PyPI (0.10.1), where tzmem installs it. The bundled copy has fixes the published one lacks, so every engine fix lands twice or the copies drift. The user decided on 9 Dec 2026: one engine, published on PyPI, which metalmind installs at a pinned version, before 1.0.

## Objective

metalmind installs the published engine instead of a bundled copy, and an existing install moves to it on its next upgrade with no reindex, no lost setting and no lost note.

## Tech Stack

- Engine: Python 3.11+, uv, published to PyPI from Nikitzu/metamind-vault-rag.
- CLI: TypeScript on Node 20, commander, vitest; installs the engine with `uv tool install`.

## Commands

- Engine tests: `uv run pytest` in metamind-vault-rag
- CLI tests: `pnpm --filter metalmind test`
- Build: `pnpm --filter metalmind build`
- Lint: `pnpm biome check`

## Project Structure

- Nikitzu/metamind-vault-rag: the engine; the fixes are ported here first.
- `cli/src/install/vault-rag.ts`: install, version check and the new migration.
- `cli/src/commands/stamp.ts`: runs the migration once.
- `cli/templates/launchd`, `cli/templates/systemd`: the watcher unit, which gains `VAULT_STATE_DIR`.
- `cli/templates/vault-rag-pkg`, `packages/vault-rag`, `cli/scripts/sync-vault-rag-pkg.mjs`: removed.
- Everything that names an engine binary: `backends/recall.ts`, `commands/index-cmd.ts`, `commands/uninstall.ts`, `install/teardown.ts`, `install/mcp.ts`, `templates/shell/aliases.sh`, `bench/`.

## Code Style

Follow the surrounding code. One constant holds the engine package and its pinned version, and every binary name is derived from it:

```ts
export const ENGINE = { pkg: 'metamind-vault-rag', version: '0.11.0' }
```

## Testing Strategy

- Engine: pytest in its repo, including the ported watcher tests.
- CLI: vitest for the install arguments, the migration steps and the unit templates.
- Migration: a copy of a real 0.33.0 install upgraded to the new version, and a clean macOS and a clean Linux machine, before any release. Recall answers the same questions before and after, and `metalmind doctor` passes.

## Boundaries

- Always: keep the state in `~/.metalmind`; keep the recall token enforced if it was.
- Ask first: publishing an engine version, because tzmem installs `metamind-vault-rag>=0.10.1` with no upper bound and new tzmem installs would pick it up.
- Never: change tzmem; delete or rebuild a user's index during the migration.

## Added

### Engine fixes ported
THE SYSTEM SHALL publish a metamind-vault-rag version containing the bundled engine's later fixes: the watcher catching up on notes changed while it was stopped, and batch embedding of 16 texts.

### Legacy setting names
WHILE a `METALMIND_` engine setting such as `METALMIND_RECALL_REQUIRE_TOKEN` is set and its `VAULT_` name is not THE SYSTEM SHALL apply the `METALMIND_` value.

### Engine from PyPI
WHEN metalmind installs the engine THE SYSTEM SHALL install metamind-vault-rag at the version metalmind pins, and SHALL NOT ship a copy of the engine in the npm package.

### Engine state stays put
THE SYSTEM SHALL run the engine with `VAULT_STATE_DIR` set to `~/.metalmind`, so indexes, calibration, the recall log and the recall token stay where they are.

### Engine migration
WHEN `metalmind stamp` runs on an install with metalmind-vault-rag THE SYSTEM SHALL install metamind-vault-rag, rewrite the watcher unit to the new binary, restart the watcher, confirm recall answers, and only then remove metalmind-vault-rag.

### Failed migration keeps the old engine
IF any step of the engine migration fails, THEN THE SYSTEM SHALL leave the old engine installed and running and report the failed step.

## Clarifications

- Decided by the user (9 Dec 2026): finish this before 1.0, in three steps: port the fixes and publish, install from PyPI, migrate in `stamp`. Not part of 0.33.1.
- tzmem pins `metamind-vault-rag>=0.10.1` and installs the engine only when none is installed. Existing tzmem installs stay on what they have; new tzmem installs get the newest version.
- Decided by the user (9 Dec 2026): the engine's next release is 1.0.0, published together with metalmind 1.0, not a 0.11.0 now. Until then metalmind keeps bundling its own copy, so 0.33.1 is unaffected.
- Decided by the user (9 Dec 2026): no release candidate. Before publishing, tzmem runs against the working copy of the engine (`tzmem init --engine-path`) on a scratch setup; after publishing, one fresh tzmem install from PyPI must recall. The tzmem repo and dev-tools stay unchanged.
- The published engine renamed its settings from `METALMIND_*` to `VAULT_*` and moved its default state to `~/.vault-rag`. The legacy names and `VAULT_STATE_DIR` cover both, so no user needs to change anything.

