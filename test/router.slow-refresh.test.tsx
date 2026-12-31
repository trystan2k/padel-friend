/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  Outlet,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RefreshStatusProvider, usePullStatus } from '../src/components/RefreshStatusProvider';
import { rereadMounted } from '../src/lib/authoritative-refresh';
import { keepPageOnLostRead } from '../src/lib/keep-page-on-lost-read';
import { refreshRoute, ROUTE_READ_DEADLINE_MS } from '../src/lib/refresh-route';
import { usePageReread } from '../src/lib/use-page-reread';
import { useRouteRefresh } from '../src/lib/use-route-refresh';
import { createI18n } from '../src/i18n/config';
import { getRouter } from '../src/router';

// The app's own router and refresh readers, with slow reads (a slow database).
const SLOW_READ_MS = 9_000;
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

async function mountRouter(readMs: number, useRefresh: () => void, onRead: () => void) {
  const root = createRootRoute();
  const match = createRoute({
    getParentRoute: () => root,
    path: '/',
    loader: () =>
      new Promise<string>((resolve) => {
        onRead();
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

describe('a slow re-read', () => {
  // The match page runs two readers: its own and the results' one.
  it('reaches the screen with one route read for both readers', async () => {
    let reads = 0;
    await mountRouter(
      SLOW_READ_MS,
      () => {
        useRouteRefresh({ scope: 'match' });
        useRouteRefresh({ scope: 'result' });
      },
      () => (reads += 1)
    );
    expect(screen.getByText('result pending')).toBeTruthy();
    stored = 'disputed';
    reads = 0;
    act(() => void rereadMounted());
    await elapse(SLOW_READ_MS);
    expect(screen.getByText('result disputed')).toBeTruthy();
    await elapse(SLOW_READ_MS * 3);
    expect(reads).toBe(1);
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
  // The deadline on one read, as a reader would wait for it.
  const DEADLINE_MS = 15_000;
  const stale = () => screen.queryByRole('button', { name: 'Try again' });
  let childRead: () => Promise<string> | string;

  /** A match page that stays mounted over a child page, with one reader. */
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
    // The app's router wraps the routes it was created with; these replaced them.
    keepPageOnLostRead(router);
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <RefreshStatusProvider>
          <RouterProvider router={router} />
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    await elapse(10);
  }

  it('gives up on a read that never settles, says so, and replaces it when asked', async () => {
    let hang = false;
    await mountMatch(() => {
      if (!hang) return stored;
      hang = false;
      return new Promise<string>(() => undefined);
    });
    hang = true;
    stored = 'disputed';

    act(() => void rereadMounted());
    await elapse(DEADLINE_MS);
    expect(stale()).toBeTruthy();
    expect(screen.getByText('result pending')).toBeTruthy();

    // No retry of its own: the next read is asked for.
    await elapse(DEADLINE_MS * 2);
    expect(screen.getByText('result pending')).toBeTruthy();
    act(() => void rereadMounted());
    await elapse(10);
    expect(screen.getByText('result disputed')).toBeTruthy();
    expect(stale()).toBeNull();
  });

  it('keeps the page when a loader throws a failure, says so, and recovers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await mountMatch(() => stored);
    childRead = () => {
      throw new Error('read failed');
    };

    act(() => void rereadMounted());
    await elapse(100);
    expect(screen.getByText('child open')).toBeTruthy();
    expect(screen.queryByText('child broken')).toBeNull();
    expect(stale()).toBeTruthy();

    childRead = () => 'open';
    act(() => void rereadMounted());
    await elapse(100);
    expect(screen.getByText('child open')).toBeTruthy();
    expect(stale()).toBeNull();
    vi.restoreAllMocks();
  });
});

describe('the notice of a page that was left', () => {
  const stale = () => screen.queryByRole('button', { name: 'Try again' });
  let readOne: () => Promise<string> | string;
  let appRouter: ReturnType<typeof getRouter>;

  async function mountApp() {
    readOne = () => 'one';
    const root = createRootRoute({
      component: function Layout() {
        usePageReread();
        return <Outlet />;
      }
    });
    const one = createRoute({
      getParentRoute: () => root,
      path: '/',
      loader: () => readOne(),
      component: function One() {
        const { setPull } = usePullStatus();
        return (
          <>
            <p>page one</p>
            <button type="button" onClick={() => setPull?.('held')}>
              pull
            </button>
          </>
        );
      },
      errorComponent: () => <p>page one broken</p>
    });
    const two = createRoute({
      getParentRoute: () => root,
      path: '/two',
      loader: () => 'two',
      component: () => <p>page two</p>
    });
    const router = getRouter();
    appRouter = router;
    Reflect.apply(router.update, router, [
      { ...router.options, history: createMemoryHistory(), routeTree: root.addChildren([one, two]) }
    ]);
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <RefreshStatusProvider>
          <RouterProvider router={router} />
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    await elapse(10);
    return async () => {
      act(() => void router.navigate({ href: '/two' }));
      await elapse(2_000);
      expect(screen.getByText('page two')).toBeTruthy();
    };
  }

  it('does not take the held notice of a pull along', async () => {
    const leave = await mountApp();
    const held = 'To keep what’s on this page, it wasn’t refreshed.';
    act(() => screen.getByRole('button', { name: 'pull' }).click());
    expect(screen.queryAllByText(held)).toHaveLength(2);
    await leave();
    expect(screen.queryAllByText(held)).toHaveLength(0);
  });

  it('drops the held notice once the route is read again', async () => {
    await mountApp();
    act(() => screen.getByRole('button', { name: 'pull' }).click());
    expect(screen.queryAllByText('To keep what’s on this page, it wasn’t refreshed.')).toHaveLength(
      2
    );
    act(() => void refreshRoute(appRouter));
    await elapse(100);
    expect(screen.queryAllByText('To keep what’s on this page, it wasn’t refreshed.')).toHaveLength(
      0
    );
  });

  it('does not follow to the next page', async () => {
    const leave = await mountApp();
    readOne = () => Promise.reject(new TypeError('Failed to fetch'));
    act(() => void rereadMounted());
    await elapse(100);
    expect(stale()).toBeTruthy();
    await leave();
    expect(stale()).toBeNull();
  });

  it('is not raised there by a read that fails late', async () => {
    const leave = await mountApp();
    readOne = () =>
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new TypeError('Failed to fetch')), 5_000)
      );
    act(() => void rereadMounted());
    await elapse(100);
    await leave();
    await elapse(ROUTE_READ_DEADLINE_MS);
    expect(stale()).toBeNull();
  });
});

describe('a read that a newer one replaced', () => {
  it('waits for the newer one past its own deadline', async () => {
    const finish: Array<() => void> = [];
    const router = {
      invalidate: () => new Promise<void>((resolve) => finish.push(resolve))
    };
    let older = 'pending';
    void refreshRoute(router).then(
      () => (older = 'fresh'),
      () => (older = 'failed')
    );
    await elapse(ROUTE_READ_DEADLINE_MS - 5_000);
    const newer = refreshRoute(router);
    // The router drops the older loads as the newer ones start.
    finish[0]?.();
    await elapse(10_000);
    expect(older).toBe('pending');
    finish[1]?.();
    await act(() => newer);
    await elapse(0);
    expect(older).toBe('fresh');
  });
});

describe('a list reader that stays mounted across a filter change', () => {
  const stale = () => screen.queryByRole('button', { name: 'Try again' });

  it('leaves its notice with the filter it was raised on', async () => {
    let fail = false;
    const root = createRootRoute();
    const list = createRoute({
      getParentRoute: () => root,
      path: '/',
      validateSearch: (search): { f?: number } => (search.f === 2 ? { f: 2 } : {}),
      loaderDeps: ({ search }) => search,
      loader: () => {
        if (fail) throw new TypeError('Failed to fetch');
        return 'rows';
      },
      component: function List() {
        useRouteRefresh({ scope: 'matches:my' });
        return <p>list</p>;
      }
    });
    const router = getRouter();
    Reflect.apply(router.update, router, [
      { ...router.options, history: createMemoryHistory(), routeTree: root.addChildren([list]) }
    ]);
    keepPageOnLostRead(router);
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <RefreshStatusProvider>
          <RouterProvider router={router} />
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    await elapse(10);
    const go = async (href: string) => {
      act(() => void router.navigate({ href }));
      await elapse(2_000);
    };
    fail = true;
    act(() => void rereadMounted());
    await elapse(100);
    expect(stale()).toBeTruthy();
    fail = false;
    await go('/?f=2');
    expect(stale()).toBeNull();
    // Coming back to the first filter does not bring its old notice back.
    await go('/');
    expect(stale()).toBeNull();
  });
});
