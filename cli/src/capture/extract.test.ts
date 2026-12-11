import { describe, expect, it } from 'vitest';
import { extractDecisions } from './extract.js';

const block = (lines: string[]) =>
  `Summary text.\n\n<metalmind-decisions>\n${lines.join('\n')}\n</metalmind-decisions>\n`;

describe('extractDecisions', () => {
  it('reads decision and reason from each line of the block', () => {
    const r = extractDecisions(
      block([
        '- Use a waiting area outside the vault | why: notes are proposed before they are written',
      ]),
    );
    expect(r.items).toEqual([
      {
        decision: 'Use a waiting area outside the vault',
        reason: 'notes are proposed before they are written',
      },
    ]);
    expect(r.droppedLong).toBe(0);
  });

  it('keeps a decision with no reason, with an empty reason', () => {
    expect(extractDecisions(block(['- Off by default'])).items).toEqual([
      { decision: 'Off by default', reason: '' },
    ]);
  });

  it('returns nothing when there is no block', () => {
    expect(extractDecisions('Just a summary.').items).toEqual([]);
  });

  it('returns nothing for an empty block', () => {
    expect(extractDecisions(block([])).items).toEqual([]);
  });

  it('returns nothing for an unclosed block', () => {
    expect(extractDecisions('<metalmind-decisions>\n- A | why: b').items).toEqual([]);
  });

  it('ignores lines that are not list items', () => {
    expect(extractDecisions(block(['none', '- A | why: b', ''])).items).toHaveLength(1);
  });

  it('drops items over 500 characters and counts them', () => {
    const r = extractDecisions(block([`- ${'x'.repeat(501)}`, '- short | why: fine']));
    expect(r.items).toEqual([{ decision: 'short', reason: 'fine' }]);
    expect(r.droppedLong).toBe(1);
  });

  it('keeps the first 8 items', () => {
    const lines = Array.from({ length: 10 }, (_, i) => `- d${i} | why: r${i}`);
    const r = extractDecisions(block(lines));
    expect(r.items.map((i) => i.decision)).toEqual([
      'd0',
      'd1',
      'd2',
      'd3',
      'd4',
      'd5',
      'd6',
      'd7',
    ]);
  });

  it('reads the last block when the summary carries an older one', () => {
    const text = `${block(['- old | why: a'])}\nlater\n${block(['- new | why: b'])}`;
    expect(extractDecisions(text).items).toEqual([{ decision: 'new', reason: 'b' }]);
  });
});
