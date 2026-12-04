import { describe, expect, it } from 'vitest';
import { decideDraft, type PlumbExport } from './draft.js';

function exported(over: Partial<PlumbExport> = {}): PlumbExport {
  return {
    change_id: 'P1',
    repo: 'plumb',
    branch: 'feat/x',
    merge: 'abc',
    intent: 'Host plugins run commands only from a fixed allowlist. The sandbox stays off.',
    intent_state: 'approved',
    paths: ['internal/hosts/run.go', 'internal/hosts/list.go'],
    claims: [
      { id: 'c1', statement: 'allowlist enforced', status: 'verified', summary: 'passed' },
      { id: 'c2', statement: 'docs updated', status: 'unknown', summary: '' },
    ],
    waivers: [{ item: 'code', reason: 'the sandbox needs root' }],
    overrides: [],
    decisions: [],
    ...over,
  };
}

describe('decideDraft', () => {
  it('takes the title and statement from the intent', () => {
    const d = decideDraft(exported());
    expect(d.title).toBe('Host plugins run commands only from a fixed allowlist');
    expect(d.statement).toBe(exported().intent);
    expect(d.status).toBe('draft');
  });

  it('caps a long title at 80 characters', () => {
    const d = decideDraft(exported({ intent: 'x'.repeat(200) }));
    expect(d.title.length).toBeLessThanOrEqual(80);
  });

  it('builds why from waiver and override reasons and verified claims only', () => {
    const d = decideDraft(
      exported({ overrides: [{ reason: 'deadline', decisions: ['no-shell'] }] }),
    );
    expect(d.why).toContain('the sandbox needs root');
    expect(d.why).toContain('deadline');
    expect(d.why).toContain('allowlist enforced');
    expect(d.why).not.toContain('docs updated');
  });

  it('applies to the repo plus the directory every changed path shares', () => {
    expect(decideDraft(exported()).applies).toEqual(['plumb', 'plumb:internal/hosts/**']);
  });

  it('applies to the repo alone when the paths share no directory', () => {
    const d = decideDraft(exported({ paths: ['README.md', 'cmd/x.go'] }));
    expect(d.applies).toEqual(['plumb']);
  });

  it('supersedes the first decision an override names', () => {
    const d = decideDraft(
      exported({ overrides: [{ reason: 'r', decisions: ['no-shell', 'other'] }] }),
    );
    expect(d.supersedes).toBe('no-shell');
  });

  it('has no supersedes without an override', () => {
    expect(decideDraft(exported()).supersedes).toBeUndefined();
  });
});
