import { createHash } from 'node:crypto';
import { chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONFIG_DIR } from '../config.js';
import type { ExtractedDecision } from './extract.js';

export const CAPTURED_DIR = join(CONFIG_DIR, 'captured');

export interface CapturedItem extends ExtractedDecision {
  id: string;
}

export interface CaptureFile {
  session_id: string;
  cwd: string;
  captured_at: string;
  dropped_by_scan: number;
  items: CapturedItem[];
}

const normalise = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

export function captureId(sessionId: string, decision: string): string {
  return createHash('sha1')
    .update(`${sessionId}\n${normalise(decision)}`)
    .digest('hex')
    .slice(0, 8);
}

const fileFor = (dir: string, sessionId: string) =>
  join(dir, `${sessionId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);

async function readFileFor(path: string): Promise<CaptureFile | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as CaptureFile;
  } catch {
    return null;
  }
}

async function writeCaptureFile(dir: string, file: CaptureFile): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const path = fileFor(dir, file.session_id);
  await writeFile(path, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600 });
  await chmod(path, 0o600);
}

export async function readCaptures(dir: string = CAPTURED_DIR): Promise<CaptureFile[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const files = await Promise.all(
    names.filter((n) => n.endsWith('.json')).map((n) => readFileFor(join(dir, n))),
  );
  return files.filter((f): f is CaptureFile => f !== null && Array.isArray(f.items));
}

export async function addCaptures(
  dir: string,
  sessionId: string,
  cwd: string,
  items: ExtractedDecision[],
  droppedByScan: number,
): Promise<{ added: number; skipped: number }> {
  const existing = await readFileFor(fileFor(dir, sessionId));
  const file: CaptureFile = existing ?? {
    session_id: sessionId,
    cwd,
    captured_at: '',
    dropped_by_scan: 0,
    items: [],
  };
  const known = new Set(file.items.map((i) => i.id));
  let added = 0;
  let skipped = 0;
  for (const item of items) {
    const id = captureId(sessionId, item.decision);
    if (known.has(id)) {
      skipped++;
      continue;
    }
    known.add(id);
    file.items.push({ id, ...item });
    added++;
  }
  if (added === 0 && droppedByScan === 0) return { added, skipped };
  file.dropped_by_scan += droppedByScan;
  file.captured_at = new Date().toISOString();
  await writeCaptureFile(dir, file);
  return { added, skipped };
}

export async function removeCapture(
  dir: string,
  id: string,
): Promise<(CapturedItem & { cwd: string; captured_at: string }) | null> {
  for (const file of await readCaptures(dir)) {
    const item = file.items.find((i) => i.id === id);
    if (!item) continue;
    file.items = file.items.filter((i) => i.id !== id);
    if (file.items.length === 0) await rm(fileFor(dir, file.session_id), { force: true });
    else await writeCaptureFile(dir, file);
    return { ...item, cwd: file.cwd, captured_at: file.captured_at };
  }
  return null;
}
