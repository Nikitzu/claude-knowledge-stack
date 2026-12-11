export const MAX_ITEMS = 8;
export const MAX_ITEM_CHARS = 500;
const OPEN = '<metalmind-decisions>';
const CLOSE = '</metalmind-decisions>';

export interface ExtractedDecision {
  decision: string;
  reason: string;
}

export function extractDecisions(summary: string): {
  items: ExtractedDecision[];
  droppedLong: number;
} {
  const start = summary.lastIndexOf(OPEN);
  const end = start < 0 ? -1 : summary.indexOf(CLOSE, start);
  if (start < 0 || end < 0) return { items: [], droppedLong: 0 };

  const items: ExtractedDecision[] = [];
  let droppedLong = 0;
  for (const raw of summary.slice(start + OPEN.length, end).split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('- ')) continue;
    const body = line.slice(2).trim();
    if (!body) continue;
    if (body.length > MAX_ITEM_CHARS) {
      droppedLong++;
      continue;
    }
    const split = body.search(/\s*\|\s*why:\s*/i);
    const decision = split < 0 ? body : body.slice(0, split).trim();
    const reason =
      split < 0
        ? ''
        : body
            .slice(split)
            .replace(/^\s*\|\s*why:\s*/i, '')
            .trim();
    if (decision) items.push({ decision, reason });
  }
  return { items: items.slice(0, MAX_ITEMS), droppedLong };
}
