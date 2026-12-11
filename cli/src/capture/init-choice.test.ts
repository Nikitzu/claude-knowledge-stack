import { describe, expect, it, vi } from 'vitest';
import { decideCapture } from './init-choice.js';

describe('decideCapture', () => {
  it('asks once, defaulting to no on a new install', async () => {
    const ask = vi.fn(async (initial: boolean) => initial);
    expect(await decideCapture({ claude: true, ask })).toBe(false);
    expect(ask).toHaveBeenCalledWith(false);
  });

  it('defaults to the recorded choice on a re-init', async () => {
    const ask = vi.fn(async (initial: boolean) => initial);
    expect(await decideCapture({ claude: true, prior: true, ask })).toBe(true);
  });

  it('takes --capture and --no-capture without asking', async () => {
    const ask = vi.fn(async () => true);
    expect(await decideCapture({ claude: true, flag: false, ask })).toBe(false);
    expect(await decideCapture({ claude: true, flag: true, ask })).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it('never asks or turns on without Claude Code among the hosts', async () => {
    const ask = vi.fn(async () => true);
    expect(await decideCapture({ claude: false, flag: true, ask })).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
});
