import { runStdio } from './server.js';

runStdio().catch((err: unknown) => {
  process.stderr.write(`metalmind mcp: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
