/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  RouterProvider,
  useRouter
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useApplyingPoll } from '../src/features/matches/use-result-correction-command';
import { RefreshStatusProvider } from '../src/components/RefreshStatusProvider';
import { REFRESH_INTERVAL_MS } from '../src/lib/authoritative-refresh';
import { useRouteRefresh } from '../src/lib/use-route-refresh';
import { getRouter } from '../src/router';

// The app's own router and refresh loops, with reads slower than their cadence (a slow database).
const LOOP_READ_MS = REFRESH_INTERVAL_MS * 3;
const APPLYING_POLL_MS = 10_000;
let stored = 'pending';

beforeEach(() => {
  stored = 'pending';
  vi.useFakeTimers();
  vi.stubGlobal('scrollTo', vi.fn<() => void>());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const elapse = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function mountRouter(readMs: number, useRefresh: () => void) {
  const root = createRootRoute();
  const match = createRoute({
    getParentRoute: () => root,
    path: '/',
    loader: () =>
      new Promise<string>((resolve) => {
        const read = stored;
        setTimeout(() => resolve(read), readMs);
      }),
    component: function Match() {
      const data = match.useLoaderData();
      useRefresh();
      return <p>result {data}</p>;
    }
  });
  const router = getRouter();
  // The app registers its route tree as the router's type; this one stands in for it.
  Reflect.apply(router.update, router, [
    { ...router.options, history: createMemoryHistory(), routeTree: root.addChildren([match]) }
  ]);
  render(
    <RefreshStatusProvider>
      <RouterProvider router={router} />
    </RefreshStatusProvider>
  );
  await elapse(readMs);
}

describe('a re-read slower than its cadence', () => {
  async function changesOnServer(readMs: number, cadenceMs: number, useRefresh: () => void) {
    await mountRouter(readMs, useRefresh);
    expect(screen.getByText('result pending')).toBeTruthy();
    stored = 'disputed';
    // The cadence, then the read that started before the change and the one after it.
    await elapse((cadenceMs + readMs) * 2);
  }

  // The match page runs two loops: its own and the results' one.
  it('still reaches the screen from the refresh loops', async () => {
    await changesOnServer(LOOP_READ_MS, REFRESH_INTERVAL_MS, () => {
      useRouteRefresh({ scope: 'match' });
      useRouteRefresh({ scope: 'result' });
    });
    expect(screen.getByText('result disputed')).toBeTruthy();
  });

  it('still reaches the screen from the poll for an applying correction', async () => {
    await changesOnServer(APPLYING_POLL_MS + 2_000, APPLYING_POLL_MS, () => {
      const router = useRouter();
      useApplyingPoll(true, () => router.invalidate({ sync: true }));
    });
    expect(screen.getByText('result disputed')).toBeTruthy();
  });
});
