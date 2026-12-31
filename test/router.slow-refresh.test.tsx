/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  Outlet,
  RouterProvider,
  useRouter
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useApplyingPoll } from '../src/features/matches/use-result-correction-command';
import { RefreshStatusProvider } from '../src/components/RefreshStatusProvider';
import { REFRESH_INTERVAL_MS } from '../src/lib/authoritative-refresh';
import { refreshRoute, ROUTE_READ_DEADLINE_MS } from '../src/lib/refresh-route';
import { useRouteRefresh } from '../src/lib/use-route-refresh';
import { createI18n } from '../src/i18n/config';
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

// The held actions trust every read applied after a command's re-read to be newer than the command.
describe('a read started before a command', () => {
  async function mountPages(readMs: () => number) {
    const root = createRootRoute();
    const read = () =>
      new Promise<string>((resolve) => {
        const value = stored;
        setTimeout(() => resolve(value), readMs());
      });
    const form = createRoute({
      getParentRoute: () => root,
      path: '/',
      loader: read,
      component: function Form() {
        return <p>form {form.useLoaderData()}</p>;
      }
    });
    const match = createRoute({
      getParentRoute: () => root,
      path: '/match',
      loader: read,
      component: function Match() {
        return <p>match {match.useLoaderData()}</p>;
      }
    });
    const router = getRouter();
    Reflect.apply(router.update, router, [
      {
        ...router.options,
        history: createMemoryHistory(),
        routeTree: root.addChildren([form, match])
      }
    ]);
    render(<RouterProvider router={router} />);
    await elapse(readMs());
    return router;
  }

  it('is never applied once a later re-read has started', async () => {
    let readMs = 10;
    const router = await mountPages(() => readMs);

    stored = 'older';
    readMs = 5_000;
    void router.invalidate({ sync: true });
    await elapse(1_000);
    stored = 'sent';
    readMs = 10_000;
    void router.invalidate({ sync: true });

    await elapse(5_000);
    expect(screen.getByText('form pending')).toBeTruthy();
    await elapse(6_000);
    expect(screen.getByText('form sent')).toBeTruthy();
  });

  it.each([
    ['finished', 1_000],
    ['still running', 0]
  ])('does not show a preload that %s when the re-read is given up', async (_, preloadFor) => {
    let readMs = 10;
    const router = await mountPages(() => readMs);
    readMs = 1_000;
    // This test's route tree is not the app's registered one.
    void Reflect.apply(router.preloadRoute, router, [{ to: '/match' }]);
    await elapse(preloadFor);

    stored = 'sent';
    readMs = ROUTE_READ_DEADLINE_MS * 2;
    const reread = refreshRoute(router).catch((error: Error) => error.message);
    await elapse(ROUTE_READ_DEADLINE_MS);
    expect(await reread).toBe('ROUTE_READ_TIMEOUT');

    void router.navigate({ href: '/match' });
    await elapse(2_000);
    expect(screen.queryByText('match pending')).toBeNull();
    await elapse(ROUTE_READ_DEADLINE_MS * 2);
    expect(screen.getByText('match sent')).toBeTruthy();
  });
});

describe('a re-read that does not end well', () => {
  // The loop's deadline on one read, as a reader would wait for it.
  const DEADLINE_MS = 15_000;
  const stale = () => screen.queryByText(/Live updates are delayed/);
  let childRead: () => Promise<string> | string;

  /** A match page that stays mounted over a child page, with one refresh loop. */
  async function mountMatch(read: () => Promise<string> | string) {
    childRead = () => 'open';
    const root = createRootRoute();
    const match = createRoute({
      getParentRoute: () => root,
      path: '/match',
      loader: read,
      component: function Match() {
        const data = match.useLoaderData();
        useRouteRefresh({ scope: 'match' });
        return (
          <>
            <p>result {data}</p>
            <Outlet />
          </>
        );
      }
    });
    const child = createRoute({
      getParentRoute: () => match,
      path: '/child',
      loader: () => childRead(),
      component: () => <p>child open</p>,
      errorComponent: () => <p>child broken</p>
    });
    const router = getRouter();
    Reflect.apply(router.update, router, [
      {
        ...router.options,
        history: createMemoryHistory({ initialEntries: ['/match/child'] }),
        routeTree: root.addChildren([match.addChildren([child])])
      }
    ]);
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <RefreshStatusProvider>
          <RouterProvider router={router} />
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    await elapse(10);
  }

  it('replaces a read that never settles, and says so meanwhile', async () => {
    let hang = false;
    await mountMatch(() => {
      if (!hang) return stored;
      hang = false;
      return new Promise<string>(() => undefined);
    });
    hang = true;
    stored = 'disputed';

    await elapse(REFRESH_INTERVAL_MS + DEADLINE_MS);
    expect(stale()).toBeTruthy();
    expect(screen.getByText('result pending')).toBeTruthy();

    await elapse(REFRESH_INTERVAL_MS * 2);
    expect(screen.getByText('result disputed')).toBeTruthy();
    expect(stale()).toBeNull();
  });

  it('counts a loader that throws as a failed read, and recovers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await mountMatch(() => stored);
    childRead = () => {
      throw new Error('read failed');
    };

    await elapse(REFRESH_INTERVAL_MS + 100);
    expect(screen.getByText('child broken')).toBeTruthy();
    expect(stale()).toBeTruthy();

    childRead = () => 'open';
    await elapse(REFRESH_INTERVAL_MS * 2 + 100);
    expect(screen.getByText('child open')).toBeTruthy();
    expect(stale()).toBeNull();
    vi.restoreAllMocks();
  });
});
