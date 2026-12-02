import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import pkg from '../../package.json' with { type: 'json' };
import { recall } from '../backends/recall.js';
import { readConfig } from '../config.js';
import { READ_TOOLS, runTool, type ToolCtx } from './tools.js';
import { WRITE_TOOLS } from './write-tools.js';

export const SERVER_INSTRUCTIONS = [
  "metalmind is the user's long-term memory: a markdown vault with semantic recall.",
  'Before non-trivial work (design, debugging, planning, decisions), call recall with a short query; rephrase two or three times if it misses.',
  'Read a whole note with read_note.',
  'Save decisions, learnings and plans with create_note after showing the user the title and content.',
  'Add tasks for today with add_action_item.',
].join(' ');

export function buildServer(ctx: ToolCtx): McpServer {
  const server = new McpServer(
    { name: 'metalmind', version: pkg.version },
    { instructions: SERVER_INSTRUCTIONS },
  );
  for (const def of [...READ_TOOLS, ...WRITE_TOOLS]) {
    server.registerTool(
      def.name,
      { description: def.description, inputSchema: def.inputSchema, annotations: def.annotations },
      (args: unknown) => runTool(def, args, ctx),
    );
  }
  return server;
}

export async function runStdio(): Promise<void> {
  const config = await readConfig();
  if (!config) throw new Error('metalmind not initialized - run `metalmind init` first');
  await buildServer({ config, recall }).connect(new StdioServerTransport());
}
