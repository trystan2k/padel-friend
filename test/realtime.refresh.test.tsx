/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createRefreshLoop,
  isUnauthenticatedError,
  reportRouteRead,
  rereadMounted,
  type RefreshContext,
  type RefreshLoop,
  type RefreshLoopOptions,
  type RefreshStatus
} from '../src/lib/authoritative-refresh';
import { useAuthoritativeRefresh } from '../src/lib/use-authoritative-refresh';

const AN_HOUR = 3_600_000;

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function setVisibility(value: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value });
  document.dispatchEvent(new Event('visibilitychange'));
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value });
  window.dispatchEvent(new Event(value ? 'online' : 'offline'));
}

/** Leaves the page and comes back, as a browser reports it: several events each way. */
async function leaveAndReturn() {
  window.dispatchEvent(new Event('blur'));
  setVisibility('hidden');
  setVisibility('visible');
  window.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(0);
}

const loops: RefreshLoop[] = [];
function started(options: RefreshLoopOptions) {
  const loop = createRefreshLoop(options);
  loops.push(loop);
  loop.start();
  return loop;
}
const reading = () => vi.fn<() => Promise<void>>().mockResolvedValue();

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});
afterEach(() => {
  cleanup();
  for (const loop of loops.splice(0)) loop.stop();
  vi.useRealTimers();
});

describe('isUnauthenticatedError', () => {
  it('matches only the session-expiry signal', () => {
    expect(isUnauthenticatedError(new Error('UNAUTHENTICATED'))).toBe(true);
    expect(isUnauthenticatedError(new Error('other'))).toBe(false);
    expect(isUnauthenticatedError('UNAUTHENTICATED')).toBe(false);
  });
});

describe('refresh readers', () => {
  it('reads nothing while the page is idle and sets no timer', async () => {
    const refresh = reading();
    started({ refresh });
    await vi.advanceTimersByTimeAsync(AN_HOUR);
    expect(refresh).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reads once per return to the foreground, however many events it raises', async () => {
    const first = reading();
    const second = reading();
    started({ refresh: first });
    started({ refresh: second });

    await leaveAndReturn();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(AN_HOUR);
    expect(first).toHaveBeenCalledTimes(1);

    await leaveAndReturn();
    expect(first).toHaveBeenCalledTimes(2);
  });

  it('reads once on reconnect and nothing while hidden or offline', async () => {
    const refresh = reading();
    const loop = started({ refresh });

    setVisibility('hidden');
    window.dispatchEvent(new Event('focus'));
    loop.refreshNow();
    expect(refresh).not.toHaveBeenCalled();
    setVisibility('visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(1);

    setOnline(false);
    loop.refreshNow();
    expect(refresh).toHaveBeenCalledTimes(1);
    setOnline(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('keeps one read in flight and queues a single trailing read', async () => {
    const gate = deferred();
    const refresh = reading().mockReturnValueOnce(gate.promise);
    const loop = started({ refresh });

    loop.refreshNow();
    loop.refreshNow();
    void rereadMounted();
    expect(refresh).toHaveBeenCalledTimes(1);
    gate.resolve();
    await vi.advanceTimersByTimeAsync(AN_HOUR);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('flags a failed read stale, does not retry, and reads again only when asked', async () => {
    const statuses: RefreshStatus[] = [];
    const refresh = reading().mockRejectedValueOnce(new Error('network'));
    started({ refresh, onStatus: (status) => statuses.push(status) });

    void rereadMounted();
    await vi.advanceTimersByTimeAsync(AN_HOUR);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(['stale']);

    void rereadMounted();
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses).toEqual(['stale', 'fresh']);
  });

  it('settles route readers, and only them, with the outcome of a route read', () => {
    const route: RefreshStatus[] = [];
    const other: RefreshStatus[] = [];
    started({ refresh: reading(), route: true, onStatus: (status) => route.push(status) });
    started({ refresh: reading(), onStatus: (status) => other.push(status) });

    reportRouteRead(false);
    reportRouteRead(true);
    expect(route).toEqual(['stale', 'fresh']);
    expect(other).toEqual([]);
  });

  it('stops for good on an authentication failure', async () => {
    const onFatal = vi.fn<(error: unknown) => void>();
    const statuses: RefreshStatus[] = [];
    const refresh = reading().mockRejectedValue(new Error('UNAUTHENTICATED'));
    started({ refresh, onFatal, onStatus: (status) => statuses.push(status) });

    await leaveAndReturn();
    expect(onFatal).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(['stopped']);
    await leaveAndReturn();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('discards the late result of a retired scope and starts clean afterwards', async () => {
    const gate = deferred();
    const contexts: RefreshContext[] = [];
    const statuses: RefreshStatus[] = [];
    const refresh = vi
      .fn<(context: RefreshContext) => Promise<void>>()
      .mockImplementationOnce((context) => {
        contexts.push(context);
        return gate.promise;
      })
      .mockResolvedValue();
    const loop = started({ refresh, onStatus: (status) => statuses.push(status) });
    loop.refreshNow();
    expect(contexts[0]!.isCurrent()).toBe(true);

    loop.stop();
    loop.start();
    expect(contexts[0]!.isCurrent()).toBe(false);
    gate.resolve();
    await vi.advanceTimersByTimeAsync(0);
    // The old read neither marks the new scope fresh nor blocks its next read.
    expect(statuses).toEqual([]);
    loop.refreshNow();
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

describe('useAuthoritativeRefresh', () => {
  it('starts after mount, uses the latest callback and cleans up on unmount', async () => {
    const first = reading();
    const second = reading();
    const { rerender, unmount } = renderHook(
      ({ refresh }) => useAuthoritativeRefresh({ scope: 'a', refresh }),
      { initialProps: { refresh: first } }
    );
    rerender({ refresh: second });
    await act(leaveAndReturn);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    unmount();
    await leaveAndReturn();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('retires the old scope on an account or community switch and drops its late result', async () => {
    const gate = deferred();
    const seen: Array<{ scope: string; current: boolean }> = [];
    const results: string[] = [];
    const { rerender, result } = renderHook(
      ({ scope }) =>
        useAuthoritativeRefresh({
          scope,
          refresh: async (context) => {
            if (scope === 'user-a') await gate.promise;
            seen.push({ scope, current: context.isCurrent() });
            if (context.isCurrent()) results.push(scope);
          }
        }),
      { initialProps: { scope: 'user-a' } }
    );
    await act(leaveAndReturn);

    rerender({ scope: 'user-b' });
    expect(result.current.status).toBe('idle');
    await act(async () => {
      gate.resolve();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(seen).toEqual([{ scope: 'user-a', current: false }]);
    expect(results).toEqual([]);

    await act(leaveAndReturn);
    expect(results).toEqual(['user-b']);
    expect(result.current.status).toBe('fresh');
  });

  it('does nothing while disabled and reports stale then fatal states', async () => {
    const refresh = reading().mockRejectedValueOnce(new Error('network'));
    const onFatal = vi.fn<(error: unknown) => void>();
    const { rerender, result } = renderHook(
      ({ enabled }) => useAuthoritativeRefresh({ scope: 'x', refresh, enabled, onFatal }),
      { initialProps: { enabled: false } }
    );
    await act(leaveAndReturn);
    expect(refresh).not.toHaveBeenCalled();

    rerender({ enabled: true });
    await act(leaveAndReturn);
    expect(result.current.status).toBe('stale');

    refresh.mockRejectedValue(new Error('UNAUTHENTICATED'));
    await act(leaveAndReturn);
    expect(result.current.status).toBe('stopped');
    expect(onFatal).toHaveBeenCalledTimes(1);
  });
});
