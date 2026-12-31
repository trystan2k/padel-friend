/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RefreshStatusProvider } from '../src/components/RefreshStatusProvider';
import { LEAGUE_DATABASE_ERRORS } from '../src/features/leagues/league-errors';
import { LEVEL_REVIEW_DATABASE_ERRORS } from '../src/features/level-reviews/level-review-errors';
import { createI18n } from '../src/i18n/config';
import {
  COMMUNITY_RPC_ERROR_CODES,
  GENERIC_CLIENT_ERROR_CODES,
  MATCH_LEAGUE_ERROR_CODES
} from '../src/lib/client-error-codes';
import { keepPageOnLostRead } from '../src/lib/keep-page-on-lost-read';
import { isReadFailure, trackReads } from '../src/lib/read-failures';
import { refreshRoute, ROUTE_READ_DEADLINE_MS } from '../src/lib/refresh-route';
import { useRouteRefresh } from '../src/lib/use-route-refresh';

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn<() => void>()));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const lost = () => new TypeError('Failed to fetch');
const load = vi.fn<() => Promise<string>>();

async function page() {
  const route = createRootRoute({
    loader: () => load(),
    component: () => <p>{route.useLoaderData()}</p>,
    errorComponent: () => <p>error screen</p>
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory() });
  keepPageOnLostRead(router);
  render(<RouterProvider router={router} />);
  await screen.findByText('first');
  return router;
}

const reread = async (router: Parameters<typeof refreshRoute>[0]) => {
  let failed: unknown;
  await act(async () => {
    await refreshRoute(router).catch((error: unknown) => (failed = error));
  });
  return failed;
};

describe('a re-read of the page', () => {
  it('that gets no response keeps what is shown and reports the failure', async () => {
    load.mockResolvedValueOnce('first').mockRejectedValueOnce(lost());
    const router = await page();
    expect(await reread(router)).toBeInstanceOf(Error);
    expect(screen.getByText('first')).toBeTruthy();

    load.mockResolvedValueOnce('second');
    expect(await reread(router)).toBeUndefined();
    expect(screen.getByText('second')).toBeTruthy();
  });

  it('that throws leaves a trace, so that a bug in a loader can be found', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bug = new TypeError('Cannot read properties of undefined');
    load.mockResolvedValueOnce('first').mockRejectedValueOnce(bug);
    await reread(await page());
    expect(warn).toHaveBeenCalledWith('reread_failed', bug);
  });

  it('that fails offline logs nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    load.mockResolvedValueOnce('first').mockRejectedValueOnce(lost());
    const router = await page();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await reread(router);
    expect(warn).not.toHaveBeenCalledWith('reread_failed', expect.anything());
  });

  it('that fails on the server keeps what is shown', async () => {
    load.mockResolvedValueOnce('first').mockRejectedValueOnce(new Error('OPERATION_FAILED'));
    const router = await page();
    expect(await reread(router)).toBeInstanceOf(Error);
    expect(screen.getByText('first')).toBeTruthy();
  });

  it('that a newer one replaces ends as the newer one does', async () => {
    load.mockResolvedValueOnce('first');
    const router = await page();
    let finish!: () => void;
    load.mockImplementationOnce(
      () => new Promise<string>((resolve) => (finish = () => resolve('older')))
    );
    let outcome: unknown = 'pending';
    act(
      () =>
        void refreshRoute(router).then(
          () => (outcome = 'fresh'),
          () => (outcome = 'failed')
        )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    load.mockRejectedValueOnce(lost());
    await reread(router);
    await act(async () => finish());
    expect(outcome).toBe('failed');
  });

  it('that the server refuses still replaces the page', async () => {
    load.mockResolvedValueOnce('first').mockRejectedValueOnce(new Error('FORBIDDEN'));
    const router = await page();
    await reread(router);
    expect(screen.getByText('error screen')).toBeTruthy();
  });
});

describe('a lost re-read of one item', () => {
  it('never shows it under the address of another', async () => {
    let pending: (() => void) | undefined;
    const root = createRootRoute();
    const item = createRoute({
      getParentRoute: () => root,
      path: '/item/$id',
      loader: ({ params }) =>
        pending === undefined && params.id === 'A'
          ? 'item A'
          : new Promise<string>((_, reject) => {
              pending = () => reject(lost());
              if (params.id === 'B') reject(lost());
            }),
      component: () => <p>{item.useLoaderData()}</p>,
      errorComponent: () => <p>error screen</p>
    });
    const router = createRouter({
      routeTree: root.addChildren([item]),
      history: createMemoryHistory({ initialEntries: ['/item/A'] })
    });
    keepPageOnLostRead(router);
    render(<RouterProvider router={router} />);
    await screen.findByText('item A');
    pending = () => undefined;
    let first: Promise<unknown> = Promise.resolve();
    act(() => void (first = refreshRoute(router).catch(() => undefined)));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    const dropped = pending;
    await act(async () => {
      // This test's route tree is not the app's registered one.
      await Reflect.apply(router.navigate, router, [{ to: '/item/$id', params: { id: 'B' } }]);
    });
    await act(async () => {
      dropped();
      await first;
    });
    expect(screen.queryByText('item A')).toBeNull();
    expect(screen.getByText('error screen')).toBeTruthy();
  });

  it('does not hide a refusal that another route gets', async () => {
    let failing = false;
    const root = createRootRoute();
    const parent = createRoute({
      getParentRoute: () => root,
      path: '/item',
      loader: () => {
        if (failing) throw lost();
        return 'parent';
      },
      component: () => <Outlet />
    });
    const child = createRoute({
      getParentRoute: () => parent,
      path: '/child',
      loader: async () => {
        if (!failing) return 'child';
        await new Promise((resolve) => setTimeout(resolve, 0));
        throw new Error('FORBIDDEN');
      },
      component: () => <p>{child.useLoaderData()}</p>,
      errorComponent: () => <p>refused</p>
    });
    const router = createRouter({
      routeTree: root.addChildren([parent.addChildren([child])]),
      history: createMemoryHistory({ initialEntries: ['/item/child'] })
    });
    keepPageOnLostRead(router);
    render(<RouterProvider router={router} />);
    await screen.findByText('child');
    failing = true;
    await reread(router);
    expect(screen.getByText('refused')).toBeTruthy();
  });
});

type Answer = { status: 'ok'; value: string } | { status: 'error'; code: string };
const ok = (value: string): Answer => ({ status: 'ok', value });
let tools: () => Promise<Answer>;
let body: () => Promise<Answer>;

/** `/item/$id` with a loader that turns failed reads into data, as the match page does. */
async function itemPage() {
  tools = async () => ok('tools');
  body = async () => ok('body');
  const root = createRootRoute();
  const item = createRoute({
    getParentRoute: () => root,
    path: '/item/$id',
    loader: async ({ params }) => {
      const reads = trackReads();
      const [organizer, content] = await Promise.all([
        reads.read(tools(), null, 'organizer'),
        reads.read(body(), null, 'content')
      ]);
      const shown = (answer: Answer | null) =>
        answer?.status === 'ok' ? `${answer.value} ${params.id}` : (answer?.code ?? 'none');
      return reads.done({ organizer: shown(organizer), content: shown(content) });
    },
    component: function Item() {
      const data: Record<'organizer' | 'content', string> = item.useLoaderData();
      return (
        <>
          <p>organizer: {data.organizer}</p>
          <p>content: {data.content}</p>
          <Reader />
          <Outlet />
        </>
      );
    }
  });
  function Reader() {
    useRouteRefresh({ scope: 'item' });
    return null;
  }
  const router = createRouter({
    routeTree: root.addChildren([item]),
    history: createMemoryHistory({ initialEntries: ['/item/A'] })
  });
  keepPageOnLostRead(router);
  render(
    <I18nextProvider i18n={createI18n('en')}>
      <RefreshStatusProvider>
        <RouterProvider router={router} />
      </RefreshStatusProvider>
    </I18nextProvider>
  );
  await screen.findByText('content: body A');
  return router;
}

const stale = () => screen.queryByRole('button', { name: 'Try again' });
const text = (value: string) => screen.queryByText(value);

describe('a re-read of a page whose loader hides failed reads', () => {
  it.each([
    ['a lost request', () => Promise.reject(lost())],
    ['a server failure', async (): Promise<Answer> => ({ status: 'error', code: 'unavailable' })],
    ['a statement timeout', () => Promise.reject(new Error('OPERATION_FAILED'))]
  ])('keeps the value shown for %s, takes the rest and says so', async (_, failure) => {
    const router = await itemPage();
    tools = failure;
    body = async () => ok('newer');

    expect(await reread(router)).toBeInstanceOf(Error);
    expect(text('organizer: tools A')).toBeTruthy();
    expect(text('content: newer A')).toBeTruthy();
    expect(stale()).toBeTruthy();

    // A second failure still has the good value to keep.
    await reread(router);
    expect(text('organizer: tools A')).toBeTruthy();
  });

  it('keeps no value over a refusal that arrives beside a lost request', async () => {
    const router = await itemPage();
    tools = () => Promise.reject(lost());
    body = async () => ({ status: 'error', code: 'forbidden' });

    await reread(router);
    expect(text('content: forbidden')).toBeTruthy();
    expect(text('organizer: tools A')).toBeTruthy();
  });

  it('keeps protecting the page after the deadline, and a late answer clears the notice', async () => {
    const router = await itemPage();
    vi.useFakeTimers();
    const later = (answer: () => Promise<Answer>) => () =>
      new Promise<void>((resolve) => setTimeout(resolve, ROUTE_READ_DEADLINE_MS * 2)).then(answer);

    tools = later(() => Promise.reject(lost()));
    const give = async () => {
      let failed: unknown;
      act(() => void refreshRoute(router).catch((error: unknown) => (failed = error)));
      await act(() => vi.advanceTimersByTimeAsync(ROUTE_READ_DEADLINE_MS));
      expect(failed).toBeInstanceOf(Error);
      expect(stale()).toBeTruthy();
      await act(() => vi.advanceTimersByTimeAsync(ROUTE_READ_DEADLINE_MS * 2));
    };
    await give();
    expect(text('organizer: tools A')).toBeTruthy();
    expect(stale()).toBeTruthy();

    tools = later(async () => ok('later'));
    await give();
    expect(text('organizer: later A')).toBeTruthy();
    expect(stale()).toBeNull();
  });
});

describe('a failed read', () => {
  it('is a lost request or a server failure, never an answer of the server', () => {
    expect([lost(), new Error('OPERATION_FAILED'), new Error('boom')].map(isReadFailure)).toEqual([
      true,
      true,
      true
    ]);
    expect(
      [
        new Error('UNAUTHENTICATED'),
        new Error('FORBIDDEN'),
        new Error('RESOURCE_NOT_FOUND'),
        new Error('NOT_COMMUNITY_ADMIN'),
        new Response(null, { status: 302 })
      ].map(isReadFailure)
    ).toEqual([false, false, false, false, false]);
  });
});

describe('a code a server function answers with', () => {
  // Every list a feature keeps of the codes it throws.
  const answers = [
    ...COMMUNITY_RPC_ERROR_CODES,
    ...MATCH_LEAGUE_ERROR_CODES,
    ...GENERIC_CLIENT_ERROR_CODES.filter((code) => code !== 'OPERATION_FAILED'),
    ...LEAGUE_DATABASE_ERRORS,
    ...LEVEL_REVIEW_DATABASE_ERRORS,
    'INVALID_LEAGUE_INPUT',
    'INVALID_LEVEL_REVIEW_INPUT',
    'PROVISIONAL_PLAYER_RESTRICTED',
    'NOT_COMMUNITY_MEMBER',
    'PLAYER_NOT_ONBOARDED',
    'STATISTICS_NOT_FOUND',
    'STATISTICS_UNAUTHENTICATED',
    'INVALID_STATISTICS_INPUT',
    'PRIVACY_REQUESTS_DISABLED',
    'PRIVACY_REQUEST_ACCOUNT_REQUIRED'
  ];

  it('is an answer, not a failed read', () => {
    expect(answers.filter((code) => isReadFailure(new Error(code)))).toEqual([]);
  });

  it('is a failed read for anything else, also a response that cannot be read', () => {
    const failures = [
      'OPERATION_FAILED',
      'INVALID_LEAGUE_RESPONSE',
      'INVALID_LEVEL_REVIEW_RESPONSE',
      'INVALID_MATCH_RESPONSE',
      'LEAGUE_UNAVAILABLE',
      'LEVEL_REVIEW_UNAVAILABLE',
      'MATCH_LIST_UNAVAILABLE'
    ];
    expect(failures.filter((code) => !isReadFailure(new Error(code)))).toEqual([]);
  });
});
