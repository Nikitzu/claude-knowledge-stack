import { readFileSync } from 'node:fs';
import { type Command, Help } from 'commander';
import { CONFIG_PATH } from './config.js';

export type Flavor = 'scadrial' | 'classic';

export function configuredFlavor(path: string = CONFIG_PATH): Flavor {
  const forced = process.env.METALMIND_FLAVOR;
  if (forced === 'scadrial' || forced === 'classic') return forced;
  try {
    return JSON.parse(readFileSync(path, 'utf8')).flavor === 'scadrial' ? 'scadrial' : 'classic';
  } catch {
    return 'classic';
  }
}

const CLASSIC: [string, string][] = [
  ['tap copper', 'recall'],
  ['store copper', 'save'],
  ['burn iron', 'symbol'],
  ['burn steel', 'rename'],
  ['burn zinc', 'debug'],
  ['burn brass', 'stamp'],
  ['burn tin', 'verbose'],
  ['burn aluminum', 'uninstall'],
  ['scribe', 'note'],
  ['atium', 'daily'],
  ['gold', 'note archive'],
  ['forge', 'group'],
  ['flare', 'notify'],
  ['pulse', 'doctor'],
  ['duralumin', 'sync'],
];

export function command(verb: string, flavor: Flavor = configuredFlavor()): string {
  if (flavor === 'classic') {
    for (const [scadrial, classic] of CLASSIC) {
      if (verb === scadrial || verb.startsWith(`${scadrial} `)) {
        return `metalmind ${classic}${verb.slice(scadrial.length)}`;
      }
    }
  }
  return `metalmind ${verb}`;
}

export const groupNoun = (flavor: Flavor = configuredFlavor()): string =>
  flavor === 'classic' ? 'group' : 'forge';

export const SCADRIAL_COMMANDS = new Set([
  'store',
  'tap',
  'burn',
  'forge',
  'scribe',
  'atium',
  'gold',
  'duralumin',
  'flare',
  'pulse',
]);

export const classicDescription = (text: string): string =>
  text
    .replace(/^Classic alias: (.)/, (_, c: string) => c.toUpperCase())
    .replace(/ \(classic alias for `\w+`\)/, '');

export function shapeHelp(program: Command, flavor: Flavor = configuredFlavor()): void {
  if (flavor === 'scadrial') return;
  const base = new Help();
  program.configureHelp({
    visibleCommands: (cmd) =>
      base
        .visibleCommands(cmd)
        .filter((c) => cmd.parent !== null || !SCADRIAL_COMMANDS.has(c.name())),
    subcommandDescription: (cmd) => classicDescription(base.subcommandDescription(cmd)),
    commandDescription: (cmd) => classicDescription(base.commandDescription(cmd)),
  });
}
