/** @vitest-environment jsdom */
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useApplyingPoll } from '../src/features/matches/use-result-correction-command';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useApplyingPoll', () => {
  it('keeps its pace when the refresh callback changes, and calls the latest one', () => {
    vi.useFakeTimers();
    const first = vi.fn<() => void>();
    const latest = vi.fn<() => void>();
    const view = renderHook(({ onRefresh }) => useApplyingPoll(true, onRefresh), {
      initialProps: { onRefresh: first }
    });
    vi.advanceTimersByTime(6_000);
    view.rerender({ onRefresh: latest });
    vi.advanceTimersByTime(4_000);
    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    view.unmount();
    vi.advanceTimersByTime(20_000);
    expect(latest).toHaveBeenCalledTimes(1);
  });
});
