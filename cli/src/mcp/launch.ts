import { fileURLToPath } from 'node:url';

export interface McpLaunch {
  command: string;
  args: string[];
}

export function metalmindMcpLaunch(entry: string = fileURLToPath(import.meta.url)): McpLaunch {
  return { command: process.execPath, args: [entry, 'mcp'] };
}
