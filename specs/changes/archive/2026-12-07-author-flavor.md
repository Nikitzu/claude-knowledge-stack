---
area: flavor
---

# Change: author-flavor

## Why

metalmind ships two spellings of every command: Scadrial (tap copper, scribe, burn brass) and classic (recall, note, stamp). Today a new user is asked to pick and Scadrial is the default, the help lists both, and the README teaches Scadrial. The Scadrial names are the author's own flavor. Everyone else should meet only classic names, while the author's install keeps working unchanged.

## Objective

Classic is the only flavor metalmind offers. Scadrial stays available as a hidden setting the author uses, and every command keeps resolving under both names so nothing that calls Scadrial names breaks.

## Tech Stack

TypeScript CLI on commander 12, clack prompts, vitest. No new dependency.

## Commands

- Test: `pnpm --filter metalmind test`
- Build: `pnpm --filter metalmind build`
- Lint: `pnpm biome check`

## Project Structure

- `cli/src/flavor.ts`: reads the configured flavor and spells a command in it
- `cli/src/cli.ts`: help shaped by flavor, hidden `--flavor` option
- `cli/src/install/wizard.ts`, `cli/src/commands/init.ts`: no theme prompt
- Messages that name a command: `commands/doctor.ts`, `judge/overlap.ts`, `scribe/*.ts`, `commands/iron.ts`
- `README.md` and `docs/`

## Code Style

Follow the surrounding code. A message names a command through the helper, not a literal:

```ts
remediation: `Run \`${command('burn brass')}\` to re-stamp.`
```

## Testing Strategy

Vitest unit tests next to the code. Tests pin the flavor with `METALMIND_FLAVOR` so they do not depend on the machine's config.

## Boundaries

- Always: keep both spellings resolving; keep an existing Scadrial install Scadrial.
- Ask first: removing any Scadrial command.
- Never: change what an existing config's flavor is.

## Added

### Classic by default
WHEN `metalmind init` runs without `--flavor` and no config exists THE SYSTEM SHALL install the classic flavor without asking.

### Existing flavor kept
WHEN `metalmind init` runs again on a machine whose config names a flavor THE SYSTEM SHALL keep that flavor.

### Hidden author flavor
WHERE `--flavor scadrial` is passed to `metalmind init` THE SYSTEM SHALL install the Scadrial flavor, and SHALL NOT list the `--flavor` option in help.

### Classic help
WHILE the configured flavor is classic or no config exists THE SYSTEM SHALL list only classic command names in `metalmind --help`, without "Classic alias" wording.

### Both names resolve
THE SYSTEM SHALL run every command under its Scadrial and its classic name whatever the configured flavor.

### Messages in the flavor
WHEN metalmind prints a message that names a command THE SYSTEM SHALL spell it in the configured flavor.

### Public docs classic
THE SYSTEM SHALL teach only classic command names in the README and the docs folder, with one note that the Scadrial names are the author's flavor and not offered to users.
