import { runPostHook, runPreHook } from '../capture/hooks.js';

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

export async function captureHookCmd(event: string): Promise<void> {
  try {
    const stdin = await readStdin();
    if (event === 'pre') process.stdout.write(`${runPreHook(stdin)}\n`);
    else if (event === 'post') await runPostHook(stdin);
  } catch {}
  process.exitCode = 0;
}
