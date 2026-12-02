# no-shell-hosts: tasks

Change: `specs/changes/no-shell-hosts.md`. One stdio MCP server in the Node CLI (`metalmind mcp`) whose tool handlers reuse recall, scribe and daily; the same server ships as a Claude Desktop extension (`.mcpb`) and is registered by absolute path for Codex and Cursor.

## Contracts

```ts
// cli/src/mcp/tools.ts
export interface ToolCtx {
  config: MetalmindConfig;          // from readConfig()
  recall: typeof recall;            // injectable for tests
  now?: () => Date;
}
export type ToolHandler<A> = (args: A, ctx: ToolCtx) => Promise<CallToolResult>;
export const TOOLS: Array<{ name: string; description: string; inputSchema: ZodRawShape;
  annotations: ToolAnnotations; handler: ToolHandler<any> }>;

// cli/src/mcp/server.ts
export function buildServer(ctx: ToolCtx): McpServer;   // registers TOOLS + instructions
export async function runStdio(): Promise<void>;         // readConfig, buildServer, StdioServerTransport

// cli/src/mcp/launch.ts
export function metalmindMcpLaunch(): { command: string; args: string[] };
// { command: process.execPath, args: [realpath(dist/cli.js), 'mcp'] }

// cli/src/judge/tap-hook.ts  (moved out of commands/tap.ts, unchanged behaviour)
export function makeTapJudgeHook(config, query: string, k: number): RecallOptions['judgeHits'];

// create_note and update_note reuse gateDraft + realGateDeps from cli/src/judge/scribe-gate.ts (already shared)
```

Tool names: recall, read_note, list_notes, create_note, update_note, patch_note, supersede_note, archive_note, rename_note, delete_note, add_action_item, new_daily_note.

## Phase 1: prefactor

- [x] **1. Move the tap judge hook into a reusable module**
  - Covers: (prefactor for Recall tool, Create note overlap refusal)
  - Acceptance: `tap` behaves exactly as before and calls the moved hook; no behaviour change. (The create gate was already shared in `judge/scribe-gate.ts`, so it does not move.)
  - Verify: `cd cli && pnpm test && pnpm typecheck`
  - Files: `cli/src/judge/tap-hook.ts`, `cli/src/commands/tap.ts`

Checkpoint: full CLI suite green, diff is moves only.

## Phase 2: the server

- [x] **2. `metalmind mcp` with the read tools**
  - Covers: Stdio server command, Server instructions, Recall tool, Read note tool, List notes tool, Tool annotations, Errors as tool results, Watcher down
  - Acceptance: an SDK `Client` over `InMemoryTransport` lists recall, read_note, list_notes with readOnlyHint; recall against a fake HTTP endpoint returns the `tap --compact` text; with the endpoint down it reports the stdio fallback; a missing note returns isError and the next call still works; `instructions` first 512 chars name recall and create_note.
  - Verify: `cd cli && pnpm test src/mcp && pnpm typecheck`
  - Files: `cli/package.json` (add `@modelcontextprotocol/sdk`), `cli/src/mcp/server.ts`, `cli/src/mcp/tools.ts`, `cli/src/mcp/tools.test.ts`, `cli/src/commands/mcp.ts`, `cli/src/cli.ts`

- [x] **3. Note write tools**
  - Covers: Create note tool, Create note overlap refusal, Note edit tools, Dry run on writes, Tool annotations
  - Acceptance: each tool writes the same file the CLI verb writes in a temp vault; create_note refuses when the stubbed gate refuses and force is false; dry_run writes nothing; delete_note carries destructiveHint; a non-today daily target without date returns isError.
  - Verify: `cd cli && pnpm test src/mcp`
  - Files: `cli/src/mcp/write-tools.ts`, `cli/src/mcp/tools.ts`, `cli/src/mcp/server.ts`, `cli/src/mcp/write-tools.test.ts`

- [x] **4. Daily tools**
  - Covers: Action item tool, Daily note tool, Dry run on writes
  - Acceptance: add_action_item appends under `## Action Items` of the dated note; new_daily_note creates the note and carries open items when `from` is given; dry_run writes nothing.
  - Verify: `cd cli && pnpm test src/mcp`
  - Files: `cli/src/mcp/write-tools.ts`, `cli/src/mcp/daily-tools.test.ts`

Checkpoint: `pnpm build` then `npx @modelcontextprotocol/inspector node cli/dist/cli.js mcp` lists 12 tools and recall returns real hits from the live vault.

## Phase 3: hosts

- [x] **5. Codex and Cursor register the stdio command**
  - Covers: Codex stdio registration, Cursor stdio registration, Registration refresh
  - Acceptance: with a stub `codex` binary, `addCodexMcpServer` runs `codex mcp add metalmind -- <node> <cli.js> mcp` and removes a stale `--url` entry first; Cursor's `mcp.json` gets `{command, args}` and a stale `{url}` entry is replaced.
  - Verify: `cd cli && pnpm test src/install`
  - Files: `cli/src/mcp/launch.ts`, `cli/src/install/codex/mcp.ts`, `cli/src/install/cursor/mcp.ts`, `cli/src/install/codex/orchestrator.ts`, `cli/src/install/cursor/orchestrator.ts`, `cli/src/install/codex.ts`, `cli/src/commands/doctor.ts` (Codex entry shape only), `cli/src/install/codex.test.ts`, `cli/src/install/codex-smoke.test.ts`, `cli/src/install/cursor/mcp.test.ts`

- [x] **6. Desktop extension bundle**
  - Covers: Desktop extension bundle
  - Acceptance: `pnpm build` emits `dist/mcp-server.js` (all deps bundled) and `dist/metalmind.mcpb`; `mcpb info dist/metalmind.mcpb` shows server type node and the tools; the unpacked bundle's server answers recall with no node_modules beside it.
  - Verify: `cd cli && pnpm build && pnpm exec mcpb info dist/metalmind.mcpb`
  - Files: `cli/tsup.config.ts`, `cli/mcpb/manifest.json`, `cli/scripts/pack-mcpb.mjs`, `cli/package.json` (build and prepack scripts, `@anthropic-ai/mcpb` dev dep), `cli/src/mcp/entry.ts`, `cli/src/mcp/manifest.test.ts`

- [x] **7. `claude-desktop` host**
  - Covers: Claude Desktop install, Claude Desktop detection, Opt-in host is additive
  - Acceptance: `claude-desktop` is a valid host in config and `--host`; detection keys on `~/Library/Application Support/Claude`; `init` lists it unchecked; `stamp --host claude-desktop` opens `dist/metalmind.mcpb` only when the installed extension's version differs (stubbed in tests), and adds the host to the saved list rather than replacing it.
  - Verify: `cd cli && pnpm test src/install src/commands`
  - Files: `cli/src/config.ts`, `cli/src/install/hosts.ts`, `cli/src/install/host-prompt.ts`, `cli/src/install/claude-desktop.ts`, `cli/src/install/claude-desktop.test.ts`, `cli/src/install/wizard.ts`, `cli/src/cli.ts`, `cli/src/commands/stamp.ts`, `cli/src/commands/init.ts`, `cli/src/install/hosts.test.ts`, `cli/src/install/host-prompt.test.ts`

- [x] **8. Doctor and uninstall**
  - Covers: Doctor reports no-shell hosts, Uninstall removes registrations
  - Acceptance: `doctor --deep` reports the Desktop extension as installed or missing (from Desktop's extensions folder) and spawns the Codex entry's command to check it answers initialize; `uninstall` removes the Codex and Cursor entries and prints the Desktop removal path.
  - Verify: `cd cli && pnpm test src/commands`
  - Files: `cli/src/commands/doctor.ts`, `cli/src/commands/uninstall.ts`, `cli/src/mcp/probe.ts`, `cli/src/mcp/probe.test.ts`, `cli/src/install/claude-desktop.ts`, `cli/src/install/claude-desktop.test.ts`

Checkpoint: `pnpm test && pnpm typecheck && pnpm biome check .` green.

## Phase 4: docs and live check

- [ ] **9. Docs and changelog**
  - Covers: (documents every requirement above)
  - Acceptance: README host table and `docs/cookbook.md` describe Claude Desktop and the ChatGPT desktop app, marked as schema-tax mode; CHANGELOG has an Unreleased entry; no em dashes.
  - Verify: `rg -n "claude-desktop|metalmind mcp" README.md docs/cookbook.md CHANGELOG.md`
  - Files: `README.md`, `docs/cookbook.md`, `docs/architecture.md`, `CHANGELOG.md`

- [ ] **10. Live acceptance**
  - Covers: Desktop extension bundle, Recall tool, Create note tool
  - Acceptance: `metalmind.mcpb` installs in Claude Desktop; a chat recalls a known note by meaning and creates an Inbox note with stamped frontmatter (deleted afterwards); Cowork availability recorded as seen. ChatGPT desktop app is not installed here, so its check is marked UNVERIFIED.
  - Verify: manual, in Claude Desktop; `metalmind scribe show <created note>`
  - Files: none
