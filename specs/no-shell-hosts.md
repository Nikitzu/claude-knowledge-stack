# Spec: no-shell-hosts

## Objective

Users of Claude Desktop and the ChatGPT desktop app get the same vault memory as Claude Code users: judged hybrid recall, reading notes, and stamped writes through scribe and atium. Success is a Desktop chat that recalls a note by meaning and saves a correctly stamped note, with no shell involved.

Out of scope: claude.ai web and mobile, ChatGPT web (remote connectors over a public URL with OAuth), forge, flare, sync, and any change to how Claude Code, Codex CLI or Cursor recall by default.

## Commands

- Build: `cd cli && pnpm build` (now also emits `dist/mcp-server.js` and `dist/metalmind.mcpb`)
- Test: `cd cli && pnpm test`
- Typecheck: `cd cli && pnpm typecheck`
- Lint: `pnpm biome check .`
- Run the server by hand: `metalmind mcp` (stdio; for MCP Inspector: `npx @modelcontextprotocol/inspector metalmind mcp`)
- Install for Claude Desktop: `metalmind stamp --host claude-desktop`
- Install for the ChatGPT desktop app and Codex: `metalmind stamp --host codex --with-mcp`

## Project Structure

- `cli/src/mcp/server.ts` → builds the McpServer, registers tools, stdio transport
- `cli/src/mcp/tools.ts` → one handler per tool, plain async functions over recall, scribe and daily
- `cli/src/mcp/*.test.ts` → handler tests against a temp vault and a stubbed recall endpoint
- `cli/src/commands/mcp.ts` → `metalmind mcp` command
- `cli/src/install/claude-desktop.ts` → stamp, detect and remove the desktop extension
- `cli/mcpb/manifest.json` → MCPB manifest; packed into `cli/dist/metalmind.mcpb`
- `cli/src/install/codex/mcp.ts`, `cli/src/install/cursor/mcp.ts` → register the stdio command instead of the dead URL
- `cli/src/commands/scribe.ts` → the Jev overlap gate moves into a function the MCP create tool reuses

## Code Style

Handlers are plain functions that return MCP results; the server file only wires them. Errors become `isError` results, never thrown across the transport. Output to stdout is reserved for the protocol, so nothing in this path uses `console.log` or clack `log`.

```ts
export async function recallTool(
  args: { query: string; depth?: 'fast' | 'deep' | 'expand'; k?: number },
  ctx: ToolCtx,
): Promise<CallToolResult> {
  const res = await ctx.recall({ vaultPath: ctx.vaultPath, query: args.query, tier: args.depth ?? 'fast', k: args.k, compact: true });
  return { content: [{ type: 'text', text: res.text }] };
}
```

Biome formatting, ESM imports with `.js` suffixes, no new abstractions beyond the handler table.

## Testing Strategy

- vitest unit tests per tool handler against a temp vault (`mkdtemp`) and a fake HTTP recall endpoint, asserting the text returned and the files written.
- One in-process round trip: an SDK `Client` connected to the server over `InMemoryTransport` lists the tools and calls recall and create_note.
- Install tests for the Codex and Cursor registration with a stub `codex` binary, as `codex.test.ts` does today.
- Manual acceptance (recorded in the PR, not automated): install `metalmind.mcpb` in Claude Desktop, recall and save from a chat; check whether the extension appears in Cowork.

## Boundaries

- Always: keep stdout protocol-clean; honour `--dry-run`-equivalent `dry_run` on every mutating tool; mark read tools `readOnlyHint` and delete `destructiveHint`; strip only sentinel-owned or metalmind-named entries on uninstall.
- Ask first: new dependencies beyond the two named above; registering any MCP server by default; touching the Python watcher; publishing the bundle anywhere outside the npm package.
- Never: register MCP for Claude Code; send vault content off the machine; write the recall auth token into any host config.

## Requirements

### Stdio server command
WHEN the user runs `metalmind mcp` THE SYSTEM SHALL serve the metalmind tools over MCP stdio, reading the vault path from the metalmind config.

### Server instructions
WHEN a host initializes the server THE SYSTEM SHALL return an `instructions` text, self-contained within its first 512 characters, telling the model to recall before non-trivial work and to save decisions with create_note.

### Recall tool
WHEN the recall tool is called with a query THE SYSTEM SHALL return the same hits `metalmind tap copper --compact` returns for that query and depth, including Jev judging when it is enabled.

### Read note tool
WHEN the read_note tool is called with a vault-relative path or kind:slug THE SYSTEM SHALL return the note's full text, as `scribe show` does.

### List notes tool
WHEN the list_notes tool is called THE SYSTEM SHALL return notes filtered by kind or project, or the N most recently modified notes.

### Create note tool
WHEN the create_note tool is called THE SYSTEM SHALL create the note through scribe create, with stamped frontmatter and MOC linking.

### Create note overlap refusal
IF Jev judging is enabled and an existing note already covers the draft and force is not set, THEN THE SYSTEM SHALL refuse the create and name the covering note.

### Note edit tools
WHEN update_note, patch_note, supersede_note, archive_note, rename_note or delete_note is called THE SYSTEM SHALL perform the matching scribe verb with the same validation and daily-date acknowledgement as the CLI.

### Action item tool
WHEN add_action_item is called THE SYSTEM SHALL append the item to the daily note for the given date through atium add.

### Daily note tool
WHEN new_daily_note is called THE SYSTEM SHALL create the daily note for the given date through atium new, carrying open items forward when asked.

### Dry run on writes
WHERE a mutating tool is called with dry_run set THE SYSTEM SHALL report the intended change and write nothing.

### Tool annotations
THE SYSTEM SHALL mark recall, read_note and list_notes as read-only and delete_note as destructive in their MCP tool annotations.

### Errors as tool results
IF a tool handler fails, THEN THE SYSTEM SHALL return an isError result carrying the message and keep the server running.

### Watcher down
IF the loopback watcher is unreachable when recall is called, THEN THE SYSTEM SHALL fall back to the stdio transport `tap` already uses and say so in the result.

### Desktop extension bundle
WHEN the CLI package is built THE SYSTEM SHALL produce `dist/metalmind.mcpb`, a valid MCPB bundle whose Node entry point is the bundled server.

### Claude Desktop install
WHEN the user runs `metalmind stamp --host claude-desktop` and the installed extension's version differs from this metalmind THE SYSTEM SHALL open `metalmind.mcpb` in Claude Desktop so the user can confirm the install.

### Opt-in host is additive
WHEN `--host` names only opt-in hosts such as claude-desktop THE SYSTEM SHALL add them to the saved host list instead of replacing it.

### Claude Desktop detection
WHERE Claude Desktop is installed THE SYSTEM SHALL offer claude-desktop in the `metalmind init` host selection, unselected by default.

### Codex stdio registration
WHEN the user runs `metalmind stamp --host codex --with-mcp` THE SYSTEM SHALL register `metalmind` in `~/.codex/config.toml` as a stdio server that starts `metalmind mcp` by absolute path, replacing a stale URL entry of the same name.

### Cursor stdio registration
WHEN the user runs `metalmind stamp --host cursor --with-mcp` THE SYSTEM SHALL write a `metalmind` entry to `~/.cursor/mcp.json` that starts `metalmind mcp` by absolute path, replacing a stale URL entry of the same name.

### Registration refresh
WHEN `metalmind stamp` runs for Codex or Cursor without `--with-mcp` and a `metalmind` MCP entry already exists THE SYSTEM SHALL rewrite it to the current node and CLI paths, so an upgrade does not leave it pointing at a removed install.

### Doctor reports no-shell hosts
WHEN `metalmind doctor --deep` runs THE SYSTEM SHALL report whether the Claude Desktop extension is installed and whether the Codex entry starts a server that answers an MCP initialize.

### Uninstall removes registrations
WHEN `metalmind uninstall` runs THE SYSTEM SHALL remove the Codex `metalmind` MCP entry and tell the user how to remove the Claude Desktop extension, which only Desktop can uninstall.
