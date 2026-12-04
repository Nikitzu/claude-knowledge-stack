import { describe, expect, it } from 'vitest';
import { STATE_CAP_CHARS } from '../judge/client.js';
import { judgeRequest } from './judge.js';
import type { DecisionNote } from './notes.js';

const note: DecisionNote = {
  stem: 'no-shell',
  relPath: 'Work/Decisions/no-shell.md',
  title: 'Plugins never get a shell',
  status: 'locked',
  applies: ['plumb'],
  body: 'Plugins may only run commands from an allowlist.',
};

describe('judgeRequest', () => {
  it('asks one yes/no question with the decision and the diff', () => {
    const req = judgeRequest(note, [{ path: 'a.go', removed: ['old'], added: ['sh -c x'] }]);
    expect(Object.values(req.questions)).toHaveLength(1);
    expect(Object.values(req.questions)[0]?.type).toBe('noul');
    expect(JSON.stringify(req.state)).toContain('Plugins may only run commands');
    expect(JSON.stringify(req.state)).toContain('+sh -c x');
  });

  it('caps the diff it sends', () => {
    const big = Array.from({ length: 2000 }, (_, i) => `line ${i}`);
    const req = judgeRequest(note, [{ path: 'a.go', removed: [], added: big }]);
    expect(req.state.change.length).toBeLessThanOrEqual(STATE_CAP_CHARS);
  });
});
