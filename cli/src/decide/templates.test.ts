import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const TEMPLATES = join(__dirname, '..', '..', 'templates');

function template(rel: string): string {
  return readFileSync(join(TEMPLATES, rel), 'utf8');
}

describe('stamped rules know about decision notes', () => {
  it('the vault block lists Work/Decisions and says only the user locks a decision', () => {
    const block = template('vault/CLAUDE.md.block.template');
    expect(block).toContain('Work/Decisions/');
    expect(block).toMatch(/never set `status: locked` yourself/);
  });

  it('the global managed block lists Work/Decisions and metalmind decide', () => {
    const block = template('.shared/managed-block-body.md');
    expect(block).toContain('Work/Decisions/');
    expect(block).toContain('metalmind decide');
  });
});
