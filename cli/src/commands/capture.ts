import { runPostHook, runPreHook } from '../capture/hooks.js';
import { type Config, readConfig, writeConfig } from '../config.js';
import { applyCaptureHooks } from '../install/settings.js';

export interface CaptureResult {
  code: number;
  out: string;
}

export interface SwitchDeps {
  readConfig: () => Promise<Config | null>;
  writeConfig: (config: Config) => Promise<void>;
  applyHooks: (enabled: boolean) => Promise<{ changed: boolean }>;
}

export async function runCaptureSwitch(on: boolean, deps: SwitchDeps): Promise<CaptureResult> {
  const config = await deps.readConfig();
  if (!config) return { code: 1, out: 'metalmind is not initialized - run `metalmind init` first' };
  if (on && !config.hosts.includes('claude')) {
    return {
      code: 1,
      out: 'compaction capture works with Claude Code only, and Claude Code is not one of your hosts',
    };
  }
  if (on) config.capture = { enabled: true };
  else delete config.capture;
  await deps.writeConfig(config);
  await deps.applyHooks(on);
  return {
    code: 0,
    out: on
      ? 'compaction capture on: decisions from Claude Code compactions wait in ~/.metalmind/captured until you keep or drop them'
      : 'compaction capture off; anything already captured is still waiting',
  };
}

export async function captureSwitchCmd(on: boolean): Promise<void> {
  const res = await runCaptureSwitch(on, {
    readConfig: () => readConfig(),
    writeConfig,
    applyHooks: (enabled) => applyCaptureHooks(enabled),
  });
  (res.code === 0 ? process.stdout : process.stderr).write(`${res.out}\n`);
  process.exitCode = res.code;
}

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
