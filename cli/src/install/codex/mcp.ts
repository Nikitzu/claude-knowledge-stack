// MCP server registration (opt-in via --with-mcp).
//
// Off by default - registering an MCP server adds the tool's JSON schema
// to every Codex turn (~150-400 tokens), violating the "zero standing
// MCP-schema tax" headline rule. Users who specifically want explicit
// tool-call ergonomics opt in via --with-mcp.
//
// Idempotent via `codex mcp list --json` precheck. Returns
// 'codex-not-found' when the binary isn't on PATH so the caller can decide
// whether to hard-fail or warn-and-continue.

import { type McpLaunch, metalmindMcpLaunch } from '../../mcp/launch.js';
import { runCommand } from '../../util/exec.js';

export const DEFAULT_CODEX_MCP_NAME = 'metalmind';

export interface CodexMcpListEntry {
  name: string;
  transport?: { type?: string; url?: string; command?: string; args?: string[] };
}

export async function listCodexMcp(codexBin: string): Promise<CodexMcpListEntry[] | null> {
  const res = await runCommand(codexBin, ['mcp', 'list', '--json']);
  if (!res.ok) return null;
  try {
    const parsed = JSON.parse(res.stdout);
    return Array.isArray(parsed) ? (parsed as CodexMcpListEntry[]) : null;
  } catch {
    return null;
  }
}

export function startsLaunch(entry: CodexMcpListEntry, launch: McpLaunch): boolean {
  const t = entry.transport;
  return (
    t?.type === 'stdio' &&
    t.command === launch.command &&
    JSON.stringify(t.args ?? []) === JSON.stringify(launch.args)
  );
}

export interface AddCodexMcpServerOptions {
  name?: string;
  launch?: McpLaunch;
  onlyIfPresent?: boolean;
  /** Override the codex binary path; defaults to `codex` on PATH. */
  codexBin?: string;
}

export interface AddCodexMcpServerResult {
  name: string;
  launch: McpLaunch;
  action: 'added' | 'already-present' | 'absent' | 'codex-not-found';
}

export async function addCodexMcpServer(
  opts: AddCodexMcpServerOptions = {},
): Promise<AddCodexMcpServerResult> {
  const name = opts.name ?? DEFAULT_CODEX_MCP_NAME;
  const launch = opts.launch ?? metalmindMcpLaunch();
  const codexBin = opts.codexBin ?? 'codex';

  const list = await listCodexMcp(codexBin);
  if (list === null) return { name, launch, action: 'codex-not-found' };
  const existing = list.find((entry) => entry.name === name);
  if (!existing && opts.onlyIfPresent) return { name, launch, action: 'absent' };
  if (existing && startsLaunch(existing, launch))
    return { name, launch, action: 'already-present' };
  const removeRes = existing ? await runCommand(codexBin, ['mcp', 'remove', name]) : null;
  const res = await runCommand(codexBin, [
    'mcp',
    'add',
    name,
    '--',
    launch.command,
    ...launch.args,
  ]);
  if (!res.ok) {
    const stale =
      removeRes && !removeRes.ok
        ? ` (after stale-remove also failed: ${removeRes.stderr || removeRes.stdout})`
        : '';
    throw new Error(`codex mcp add failed${stale}: ${res.stderr || res.stdout}`);
  }
  return { name, launch, action: 'added' };
}

export interface RemoveCodexMcpServerOptions {
  name?: string;
  codexBin?: string;
}

export interface RemoveCodexMcpServerResult {
  name: string;
  action: 'removed' | 'absent' | 'codex-not-found';
}

export async function removeCodexMcpServer(
  opts: RemoveCodexMcpServerOptions = {},
): Promise<RemoveCodexMcpServerResult> {
  const name = opts.name ?? DEFAULT_CODEX_MCP_NAME;
  const codexBin = opts.codexBin ?? 'codex';
  const list = await listCodexMcp(codexBin);
  if (list === null) return { name, action: 'codex-not-found' };
  if (!list.some((entry) => entry.name === name)) {
    return { name, action: 'absent' };
  }
  const res = await runCommand(codexBin, ['mcp', 'remove', name]);
  if (!res.ok) {
    throw new Error(`codex mcp remove failed: ${res.stderr || res.stdout}`);
  }
  return { name, action: 'removed' };
}
