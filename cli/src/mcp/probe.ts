import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { McpLaunch } from './launch.js';

export async function probeMcpServer(
  launch: McpLaunch,
  timeoutMs = 15_000,
): Promise<{ ok: boolean; detail: string }> {
  const client = new Client({ name: 'metalmind-doctor', version: '0.0.0' });
  const transport = new StdioClientTransport({
    command: launch.command,
    args: launch.args,
    stderr: 'ignore',
  });
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs / 1000}s`)), timeoutMs);
  });
  try {
    const tools = await Promise.race([
      client.connect(transport).then(() => client.listTools()),
      timeout,
    ]);
    return { ok: true, detail: `answers initialize, ${tools.tools.length} tools` };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
    await client.close().catch(() => undefined);
  }
}
