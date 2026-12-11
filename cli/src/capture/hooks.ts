import { extractDecisions, MAX_ITEMS } from './extract.js';
import { looksSecret } from './secrets.js';
import { addCaptures, CAPTURED_DIR } from './store.js';

export const CAPTURE_INSTRUCTION = [
  'At the very end of the summary, add a block listing the decisions made in this session, so metalmind can offer to save them.',
  'Use exactly this format, one decision per line, at most ' + MAX_ITEMS + ' lines:',
  '<metalmind-decisions>',
  '- <the decision, in one sentence> | why: <the reason it was made>',
  '</metalmind-decisions>',
  'List only decisions and their reasons: choices between options, rules agreed with the user, conclusions that change what happens next. Leave out work done, progress, and plans not yet decided.',
  'Never include secrets, tokens, passwords, API keys, credentials, or any value from a .env file.',
  'If no decisions were made, write the two tag lines with nothing between them.',
].join('\n');

export function runPreHook(_stdin: string): string {
  return CAPTURE_INSTRUCTION;
}

export async function runPostHook(stdin: string, dir: string = CAPTURED_DIR): Promise<void> {
  try {
    const input = JSON.parse(stdin) as {
      session_id?: unknown;
      cwd?: unknown;
      compact_summary?: unknown;
    };
    if (typeof input.session_id !== 'string' || !input.session_id) return;
    if (typeof input.compact_summary !== 'string') return;
    const { items } = extractDecisions(input.compact_summary);
    const clean = items.filter((i) => !looksSecret(`${i.decision} ${i.reason}`));
    const dropped = items.length - clean.length;
    if (clean.length === 0 && dropped === 0) return;
    await addCaptures(
      dir,
      input.session_id,
      typeof input.cwd === 'string' ? input.cwd : '',
      clean,
      dropped,
    );
  } catch {}
}
