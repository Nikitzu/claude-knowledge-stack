import { clipForState, judge, type Question } from '../judge/client.js';
import type { Hunk } from './check.js';
import type { DecisionNote } from './notes.js';

export const CONFLICT_ABOVE = 0.7;
export const PASS_BELOW = 0.3;

export interface JudgeRequest {
  state: { decision: { title: string; statement: string; applies: string[] }; change: string };
  questions: Record<string, Question>;
}

export function judgeRequest(note: DecisionNote, hunks: Hunk[]): JudgeRequest {
  const change = hunks
    .map((h) =>
      [`--- ${h.path}`, ...h.removed.map((l) => `-${l}`), ...h.added.map((l) => `+${l}`)].join(
        '\n',
      ),
    )
    .join('\n');
  return {
    state: {
      decision: {
        title: note.title,
        statement: clipForState(note.body ?? ''),
        applies: note.applies,
      },
      change: clipForState(change),
    },
    questions: {
      contradicts: {
        type: 'noul',
        instructions:
          'Does the change (state.change, a unified diff) contradict the decision (state.decision), so that merging it would go against what the decision says?',
        criteria: {
          true: 'Yes: the change does what the decision rules out, or undoes what it requires.',
          false: 'No: the change is unrelated to the decision or consistent with it.',
        },
      },
    },
  };
}

export function makeJudge(
  model: string,
): (note: DecisionNote, hunks: Hunk[]) => Promise<number | null> {
  return async (note, hunks) => {
    const res = await judge({ ...judgeRequest(note, hunks), model });
    const answer = res.answers?.contradicts;
    return answer?.type === 'noul' ? answer.noul : null;
  };
}
