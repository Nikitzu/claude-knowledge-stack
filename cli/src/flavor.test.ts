import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, describe, expect, it } from 'vitest';
import { classicDescription, command, configuredFlavor, shapeHelp } from './flavor.js';

const saved = process.env.METALMIND_FLAVOR;
afterEach(() => {
  process.env.METALMIND_FLAVOR = saved;
});

function configWith(flavor?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'mm-flavor-'));
  const path = join(dir, 'config.json');
  if (flavor) writeFileSync(path, JSON.stringify({ flavor }));
  return path;
}

describe('configured flavor', () => {
  it('is classic with no config', () => {
    delete process.env.METALMIND_FLAVOR;
    expect(configuredFlavor(configWith())).toBe('classic');
  });
  it('is scadrial only when the config says so', () => {
    delete process.env.METALMIND_FLAVOR;
    expect(configuredFlavor(configWith('scadrial'))).toBe('scadrial');
    expect(configuredFlavor(configWith('classic'))).toBe('classic');
  });
});

describe('command spelling', () => {
  it('spells Scadrial verbs classically for classic users', () => {
    expect(command('burn brass', 'classic')).toBe('metalmind stamp');
    expect(command('scribe update work:a', 'classic')).toBe('metalmind note update work:a');
    expect(command('atium add --date 2026-01-02', 'classic')).toBe(
      'metalmind daily add --date 2026-01-02',
    );
    expect(command('gold', 'classic')).toBe('metalmind note archive');
  });
  it('keeps Scadrial verbs for the Scadrial flavor and leaves shared verbs alone', () => {
    expect(command('burn brass', 'scadrial')).toBe('metalmind burn brass');
    expect(command('doctor', 'classic')).toBe('metalmind doctor');
    expect(command('scribes', 'classic')).toBe('metalmind scribes');
  });
});

describe('help', () => {
  function build(flavor: 'scadrial' | 'classic'): string {
    const program = new Command('metalmind');
    shapeHelp(program, flavor);
    program.command('tap').description('Feruchemy - withdraw state');
    program.command('recall').description('Classic alias: recall notes from the vault');
    program
      .command('doctor')
      .description('Diagnose installation state (classic alias for `pulse`)');
    return program.helpInformation();
  }
  it('lists only classic names, without alias wording, for classic users', () => {
    const help = build('classic');
    expect(help).not.toMatch(/\btap\b/);
    expect(help).toContain('Recall notes from the vault');
    expect(help).toContain('Diagnose installation state');
    expect(help).not.toMatch(/alias/i);
  });
  it('lists both for the Scadrial flavor', () => {
    expect(build('scadrial')).toMatch(/\btap\b/);
  });
  it('strips the alias wording on a command page too', () => {
    const program = new Command('metalmind');
    shapeHelp(program, 'classic');
    const recall = program
      .command('recall')
      .description('Classic alias: recall notes from the vault');
    expect(recall.helpInformation()).toContain('Recall notes from the vault');
    expect(recall.helpInformation()).not.toMatch(/alias/i);
  });
  it('strips the alias wording', () => {
    expect(classicDescription('Classic alias: vault note CRUD')).toBe('Vault note CRUD');
  });
});
