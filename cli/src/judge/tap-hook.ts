import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RecallOptions } from '../backends/recall.js';
import type { Config } from '../config.js';
import { judge as judgeCall } from './client.js';
import { appendJudgeLog, entryFromResult, head } from './log.js';
import { formatJudgedTail, judgeHits } from './rerank.js';

export function makeTapJudgeHook(
  config: Config,
  query: string,
  k: number,
): NonNullable<RecallOptions['judgeHits']> {
  return async (hits: Array<Record<string, unknown>>) => {
    const r = await judgeHits({
      query,
      hits,
      k,
      judge: ({ state, questions }) => judgeCall({ state, questions, model: config.judge.model }),
      readNote: (file) => readFile(join(config.vaultPath, file), 'utf8'),
    });
    const files = Object.fromEntries(
      hits.map((h, i) => [`h${i}`, typeof h.file === 'string' ? h.file : undefined]),
    );
    const merged = {
      answers: r.results.some((x) => x.answers)
        ? Object.assign({}, ...r.results.map((x) => x.answers ?? {}))
        : null,
      unjudged: r.results.find((x) => x.unjudged)?.unjudged,
      status: r.results.find((x) => x.status)?.status,
      usage: r.results.reduce(
        (acc, x) =>
          x.usage
            ? {
                input_tokens: acc.input_tokens + x.usage.input_tokens,
                output_tokens: acc.output_tokens + x.usage.output_tokens,
              }
            : acc,
        { input_tokens: 0, output_tokens: 0 },
      ),
    };
    await appendJudgeLog({
      ...entryFromResult(
        {
          command: 'tap',
          model: config.judge.model,
          latency_ms: r.latency_ms,
          decision: r.judged ? `kept ${r.kept} of ${r.total}` : 'unjudged',
        },
        merged,
        files,
      ),
      ...(config.judge.logContent
        ? {
            content: {
              query,
              candidates: hits.map((h, i) => ({
                id: `h${i}`,
                title: typeof h.file === 'string' ? h.file : '',
                head: head(String(h.text ?? '')),
              })),
            },
          }
        : {}),
    });
    return { hits: r.hits, tail: r.judged ? formatJudgedTail(r) : (r.unjudgedLine ?? '') };
  };
}
