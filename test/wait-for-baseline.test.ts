import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitForBaseline } from './helpers/wait-for-baseline';

describe('waitForBaseline', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns after one read when the count already matches', async () => {
    const readCount = vi.fn<() => Promise<number>>().mockResolvedValue(0);
    await waitForBaseline(readCount, 0);
    expect(readCount).toHaveBeenCalledOnce();
  });

  it('reads again while a closed backend is still listed', async () => {
    const readCount = vi.fn<() => Promise<number>>().mockResolvedValueOnce(1).mockResolvedValue(0);
    const done = waitForBaseline(readCount, 0);
    await vi.advanceTimersByTimeAsync(50);
    await done;
    expect(readCount).toHaveBeenCalledTimes(2);
  });

  it('still fails on a real leak, naming the last count', async () => {
    const readCount = vi.fn<() => Promise<number>>().mockResolvedValue(2);
    const failure = waitForBaseline(readCount, 0).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await failure).toEqual(
      new Error('Trusted SQL transport backend count 2 did not return to baseline 0')
    );
  });
});
