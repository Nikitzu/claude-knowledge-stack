import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addCaptures, readCaptures, removeCapture } from './store.js';

describe('capture store', () => {
  let dir: string;
  beforeEach(async () => {
    dir = join(await mkdtemp(join(tmpdir(), 'mm-capture-')), 'captured');
  });
  afterEach(async () => {
    await rm(join(dir, '..'), { recursive: true, force: true });
  });

  it('stores items per session with ids, owner-only', async () => {
    const r = await addCaptures(dir, 's1', '/work/repo', [{ decision: 'A', reason: 'b' }], 0);
    expect(r).toEqual({ added: 1, skipped: 0 });
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    const file = join(dir, 's1.json');
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const saved = JSON.parse(await readFile(file, 'utf8'));
    expect(saved.session_id).toBe('s1');
    expect(saved.cwd).toBe('/work/repo');
    expect(saved.items[0]).toMatchObject({ decision: 'A', reason: 'b' });
    expect(saved.items[0].id).toMatch(/^[0-9a-f]{8}$/);
  });

  it('skips an item already stored for the session, ignoring case and spacing', async () => {
    await addCaptures(dir, 's1', '/r', [{ decision: 'Use  the Inbox', reason: 'x' }], 0);
    const r = await addCaptures(dir, 's1', '/r', [{ decision: 'use the inbox', reason: 'y' }], 0);
    expect(r).toEqual({ added: 0, skipped: 1 });
    expect((await readCaptures(dir))[0]?.items).toHaveLength(1);
  });

  it('adds up the scan-dropped count across compactions', async () => {
    await addCaptures(dir, 's1', '/r', [{ decision: 'A', reason: '' }], 1);
    await addCaptures(dir, 's1', '/r', [], 2);
    expect((await readCaptures(dir))[0]?.dropped_by_scan).toBe(3);
  });

  it('writes no file when there is nothing to add and nothing dropped', async () => {
    await addCaptures(dir, 's1', '/r', [], 0);
    expect(await readCaptures(dir)).toEqual([]);
  });

  it('removes an item by id and deletes an emptied file', async () => {
    await addCaptures(dir, 's1', '/r', [{ decision: 'A', reason: '' }], 0);
    const [file] = await readCaptures(dir);
    const id = file?.items[0]?.id ?? '';
    expect(await removeCapture(dir, id)).toMatchObject({ decision: 'A' });
    expect(await readCaptures(dir)).toEqual([]);
    expect(await removeCapture(dir, id)).toBeNull();
  });

  it('reads nothing when the directory does not exist', async () => {
    expect(await readCaptures(join(dir, 'missing'))).toEqual([]);
  });
});
