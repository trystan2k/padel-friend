/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRoute,
  createRouter,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n, type Locale } from '../src/i18n/config';
import { keepPageOnLostRead } from '../src/lib/keep-page-on-lost-read';
import { refreshRoute } from '../src/lib/refresh-route';
import { getRouter } from '../src/router';
import { Route as RootRoute } from '../src/routes/__root';
import { Route as ProtectedRoute } from '../src/routes/_protected';
import { Route as PlatformAdminRoute } from '../src/routes/_protected.platform-admin';

// The app's own root and sign-in guard in a real router, with the server functions they read.
const mocks = vi.hoisted(() => ({
  status: vi.fn<() => Promise<unknown>>(),
  locale: vi.fn<() => Promise<string>>(),
  session: vi.fn<() => Promise<unknown>>(),
  data: vi.fn<() => Promise<string>>(),
  access: vi.fn<() => Promise<{ is_platform_admin: boolean }>>(),
  saveLocale: vi.fn<(input: { data: string }) => Promise<void>>(async () => undefined),
  saveTheme: vi.fn<(input: { data: string }) => Promise<void>>(async () => undefined)
}));
vi.mock('../src/features/level-reviews/level-review.functions', () => ({
  getLevelReviewAccess: mocks.access
}));
// Without Start's compiler an isomorphic function runs its server half: this is a browser.
vi.mock('@tanstack/react-start', async (original) => ({
  ...(await original<typeof import('@tanstack/react-start')>()),
  createIsomorphicFn: () => ({
    server: () => ({ client: (run: () => unknown) => run })
  })
}));
vi.mock('../src/features/player/player.functions', () => ({ getOnboardingStatus: mocks.status }));
vi.mock('../src/i18n/locale.functions', () => ({
  getInitialLocale: mocks.locale,
  saveLocale: mocks.saveLocale
}));
vi.mock('../src/features/theme/theme.functions', () => ({
  getInitialTheme: async () => 'light',
  saveTheme: mocks.saveTheme
}));
vi.mock('../src/lib/supabase/client', () => ({
  getBrowserClient: () => ({ auth: { getSession: mocks.session } })
}));
vi.mock('../src/lib/use-auth-identity-guard', () => ({ useAuthIdentityGuard: () => {} }));
vi.mock('../src/features/app-shell/AppShell', () => ({ AppShell: () => null }));
vi.mock('../src/features/app-shell/PullToRefresh', () => ({ PullToRefresh: () => null }));
vi.mock('../src/components/PwaRegistration', () => ({ PwaRegistration: () => null }));
vi.mock('../src/components/DevStyleXInject', () => ({ DevStyleXInject: () => null }));

const signedIn = { authenticated: true, userId: 'player-1', complete: true };
const signedOut = { authenticated: false, userId: null, complete: false };
const owesPassword = { authenticated: true, userId: 'player-1', complete: false };
const sessionOf = (userId: string | null) => ({
  data: { session: userId ? { user: { id: userId } } : null }
});
/** A statement timeout, as the server function reports it. */
const timeout = () => new Error('OPERATION_FAILED');

// The file routes, attached as the generated route tree does it.
Reflect.apply(Reflect.get(ProtectedRoute, 'update'), ProtectedRoute, [
  { id: '/_protected', getParentRoute: () => RootRoute }
]);
const pageRoute = createRoute({
  getParentRoute: () => ProtectedRoute,
  path: '/page',
  component: () => (
    <main>
      <label>
        Score
        <input />
      </label>
    </main>
  )
});
/** A page whose own read can fail, under the guard. */
const dataRoute = createRoute({
  getParentRoute: () => ProtectedRoute,
  path: '/data',
  loader: () => mocks.data(),
  component: () => <p>data page</p>
});
/** A page that reads fine and then cannot be drawn. */
const brokenRoute = createRoute({
  getParentRoute: () => ProtectedRoute,
  path: '/broken',
  loader: () => mocks.data(),
  component: () => {
    throw new Error('cannot draw');
  }
});
Reflect.apply(Reflect.get(PlatformAdminRoute, 'update'), PlatformAdminRoute, [
  { id: '/platform-admin', path: '/platform-admin', getParentRoute: () => ProtectedRoute }
]);
const queueRoute = createRoute({
  getParentRoute: () => PlatformAdminRoute,
  path: '/queue',
  component: () => (
    <label>
      Note
      <input />
    </label>
  )
});
const publicPage = (path: '/other' | '/login' | '/onboarding') =>
  createRoute({
    getParentRoute: () => (path === '/other' ? ProtectedRoute : RootRoute),
    path,
    // A page of a sign-in journey, whose own read can fail.
    ...(path === '/onboarding' && { loader: () => mocks.data() }),
    component: () => <p>at {path}</p>
  });
const routeTree = RootRoute.addChildren([
  ProtectedRoute.addChildren([
    pageRoute,
    dataRoute,
    brokenRoute,
    PlatformAdminRoute.addChildren([queueRoute]),
    publicPage('/other')
  ]),
  publicPage('/login'),
  publicPage('/onboarding')
]);

function mount(path = '/page') {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    // The app's own screen for a route without one.
    defaultErrorComponent: getRouter().options.defaultErrorComponent!
  });
  keepPageOnLostRead(router);
  render(<RouterProvider router={router} />, { container: document });
  return router;
}

/** A page on screen with something typed into it. */
async function openPage() {
  const router = mount();
  await userEvent.type(await screen.findByRole('textbox', { name: 'Score' }), '6-4');
  return router;
}

const reread = async (router: Parameters<typeof refreshRoute>[0]) => {
  let failed: unknown;
  await act(async () => {
    await refreshRoute(router).catch((error: unknown) => (failed = error));
  });
  return failed;
};

const typed = () => screen.queryByRole<HTMLInputElement>('textbox', { name: 'Score' })?.value;
const notice = () => screen.queryByRole('button', { name: 'Try again' });
const errorTitle = (locale: Locale = 'en') =>
  screen.queryByRole('heading', { level: 1, name: createI18n(locale).t('loadError.title') });
const retryButton = (locale: Locale = 'en') =>
  screen.getByRole('button', { name: createI18n(locale).t('loadError.retry') });

const control = (key: 'language' | 'theme') =>
  screen.getByRole('combobox', { name: createI18n('en').t(key) });
/** The public chrome draws an icon over each control; the other pages draw a short word. */
const drawsIcon = (key: 'language' | 'theme') =>
  Boolean(control(key).closest('label')?.querySelector('svg'));

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn<() => void>());
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mocks.status.mockReset().mockResolvedValue(signedIn);
  mocks.locale.mockReset().mockResolvedValue('en');
  mocks.session.mockReset().mockResolvedValue(sessionOf('player-1'));
  mocks.data.mockReset().mockResolvedValue('data');
  mocks.access.mockReset().mockResolvedValue({ is_platform_admin: true });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.appHydrated;
  document.documentElement.lang = '';
});

describe('a re-read whose sign-in guard fails', () => {
  it('keeps the page and what was typed, says so, and recovers with the next one', async () => {
    const router = await openPage();
    mocks.status.mockRejectedValue(timeout());

    expect(await reread(router)).toBeInstanceOf(Error);
    expect(typed()).toBe('6-4');
    expect(notice()).toBeTruthy();
    expect(errorTitle()).toBeNull();

    mocks.status.mockResolvedValue(signedIn);
    expect(await reread(router)).toBeUndefined();
    expect(typed()).toBe('6-4');
    expect(notice()).toBeNull();
  });

  it('keeps the page when the language cannot be read either', async () => {
    const router = await openPage();
    mocks.status.mockRejectedValue(timeout());
    mocks.locale.mockRejectedValue(timeout());

    await reread(router);
    expect(typed()).toBe('6-4');
  });

  it('shows no notice for a navigation', async () => {
    const router = await openPage();
    mocks.status.mockRejectedValue(timeout());

    // This test's route tree is not the app's registered one.
    await act(async () => {
      await Reflect.apply(router.navigate, router, [{ to: '/other' }]);
    });
    expect(await screen.findByText('at /other')).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it.each([
    ['another account', 'player-2'],
    ['nobody', null]
  ])('does not reuse the answer when the browser now belongs to %s', async (_, userId) => {
    const router = await openPage();
    mocks.status.mockRejectedValue(timeout());
    mocks.session.mockResolvedValue(sessionOf(userId));

    expect(await reread(router)).toBeInstanceOf(Error);
    expect(typed()).toBeUndefined();
    expect(errorTitle()).toBeTruthy();
  });

  it('does not reuse the answer for a refusal', async () => {
    const router = await openPage();
    mocks.status.mockRejectedValue(new Error('UNAUTHENTICATED'));

    await reread(router);
    expect(typed()).toBeUndefined();
    expect(errorTitle()).toBeTruthy();
  });

  // Signed out, expired, erased and frozen are all the same answer of the server.
  it.each([
    ['a session that is gone', signedOut, '/login'],
    ['a password that is still owed', owesPassword, '/onboarding']
  ])('redirects for %s', async (_, answer, to) => {
    const router = await openPage();
    mocks.status.mockResolvedValue(answer);

    await reread(router);
    expect(await screen.findByText(`at ${to}`)).toBeTruthy();
  });

  it.each([
    ['a session that is gone', signedOut, '/login'],
    ['a password that is still owed', owesPassword, '/onboarding']
  ])('still redirects for %s when the next read fails', async (_, answer, to) => {
    const router = await openPage();
    // A link preload gets the answer while the page stays.
    mocks.status.mockResolvedValueOnce(answer).mockRejectedValue(timeout());
    await act(async () => {
      await Reflect.apply(router.preloadRoute, router, [{ to: '/other' }]);
    });

    await reread(router);
    expect(await screen.findByText(`at ${to}`)).toBeTruthy();
  });
});

it('redirects when the answer turns signed out while the session is checked', async () => {
  const router = await openPage();
  let check!: (value: unknown) => void;
  mocks.session.mockImplementationOnce(() => new Promise((resolve) => (check = resolve)));
  mocks.status.mockRejectedValueOnce(timeout()).mockResolvedValue(signedOut);
  let read: Promise<unknown> = Promise.resolve();
  act(() => void (read = refreshRoute(router).catch(() => undefined)));
  await waitFor(() => expect(mocks.session).toHaveBeenCalled());
  // A link preload gets the answer meanwhile.
  await act(async () => {
    await Reflect.apply(router.preloadRoute, router, [{ to: '/other' }]);
  });

  await act(async () => {
    check(sessionOf(null));
    await read;
  });
  expect(await screen.findByText('at /login')).toBeTruthy();
});

describe('a re-read of a platform-admin page', () => {
  const note = () => screen.queryByRole<HTMLInputElement>('textbox', { name: 'Note' })?.value;
  async function openQueue() {
    const router = mount('/platform-admin/queue');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Note' }), 'seen');
    return router;
  }

  it('that fails keeps the page, says so and recovers', async () => {
    const router = await openQueue();
    mocks.access.mockRejectedValue(timeout());

    expect(await reread(router)).toBeInstanceOf(Error);
    expect(note()).toBe('seen');
    expect(notice()).toBeTruthy();

    mocks.access.mockResolvedValue({ is_platform_admin: true });
    expect(await reread(router)).toBeUndefined();
    expect(note()).toBe('seen');
    expect(notice()).toBeNull();
  });

  it.each([
    ['a refusal', () => Promise.reject(new Error('LEVEL_REVIEW_FORBIDDEN'))],
    ['access that was taken away', async () => ({ is_platform_admin: false })]
  ])('still drops the page for %s', async (_, answer) => {
    const router = await openQueue();
    mocks.access.mockImplementation(answer);

    await reread(router);
    expect(note()).toBeUndefined();
  });

  it('leaves no notice behind when the retry of its error screen succeeds', async () => {
    mocks.access.mockRejectedValue(timeout());
    mount('/platform-admin/queue');
    await screen.findByRole('alert');
    // The tab is left and returned to.
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

    mocks.access.mockResolvedValue({ is_platform_admin: true });
    await userEvent.click(
      screen.getByRole('button', { name: createI18n('en').t('levelReview.errors.retry') })
    );
    expect(await screen.findByRole('textbox', { name: 'Note' })).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it('never lets a first load through', async () => {
    mocks.access.mockRejectedValue(timeout());
    mount('/platform-admin/queue');

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(note()).toBeUndefined();
  });
});

describe('the retry of the error screen', () => {
  /** A read that settles when the test says so. */
  function held<T>(read: { mockImplementation: (run: () => Promise<T>) => unknown }) {
    const settle: { fail: () => void; succeed: (value: T) => void } = {
      fail: () => {},
      succeed: () => {}
    };
    read.mockImplementation(
      () =>
        new Promise<T>((resolve, reject) => {
          settle.succeed = resolve;
          settle.fail = () => reject(timeout());
        })
    );
    return settle;
  }
  const announced = () => document.querySelector('main output')!;
  const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

  it.each([
    ['the sign-in guard', '/page', () => mocks.status, signedIn],
    ['the page’s own read', '/data', () => mocks.data, 'data']
  ] as const)(
    'stays busy until the read of %s settles, adds none for another tap and says when it failed',
    async (_name, path, readOf, answer) => {
      const read = readOf() as ReturnType<typeof vi.fn<() => Promise<unknown>>>;
      read.mockRejectedValue(timeout());
      mount(path);
      await waitFor(() => expect(errorTitle()).toBeTruthy());
      let settle = held(read);
      const calls = read.mock.calls.length;

      await userEvent.click(retryButton());
      await settled();
      await userEvent.click(retryButton());
      await userEvent.keyboard('{Enter}');
      expect(read).toHaveBeenCalledTimes(calls + 1);
      expect(retryButton().getAttribute('aria-busy')).toBe('true');
      expect(document.activeElement).toBe(retryButton());
      const region = announced();
      expect(region.textContent).toBe('');

      const seenEmpty = new Set<Element>();
      const watch = new MutationObserver(() => {
        const now = announced();
        if (now && now.textContent === '') seenEmpty.add(now);
      });
      watch.observe(document, { subtree: true, childList: true, characterData: true });
      await act(async () => settle.fail());
      await settled();
      watch.disconnect();
      // A live region is only spoken when it changes: the one that says it was there empty first.
      expect(seenEmpty.has(announced()) || announced() === region).toBe(true);
      expect(announced().textContent).toBe(createI18n('en').t('loadError.title'));
      expect(retryButton().getAttribute('aria-busy')).toBeNull();
      expect(document.activeElement).toBe(retryButton());

      settle = held(read);
      await userEvent.click(retryButton());
      expect(announced().textContent).toBe('');
      // A retry that works must not be spoken as a failure on its way out.
      let spoken = '';
      const listen = new MutationObserver(() => (spoken += announced()?.textContent ?? ''));
      listen.observe(document, { subtree: true, childList: true, characterData: true });
      await act(async () => settle.succeed(answer));
      await waitFor(() => expect(errorTitle()).toBeNull());
      await settled();
      listen.disconnect();
      expect(spoken).toBe('');
    }
  );

  it('says so when the read succeeds but the page still cannot be drawn', async () => {
    mount('/broken');
    await waitFor(() => expect(errorTitle()).toBeTruthy());
    const calls = mocks.data.mock.calls.length;

    await userEvent.click(retryButton());
    await settled();
    expect(mocks.data).toHaveBeenCalledTimes(calls + 1);
    expect(announced().textContent).toBe(createI18n('en').t('loadError.title'));
    expect(retryButton().getAttribute('aria-busy')).toBeNull();
    expect(document.activeElement).toBe(retryButton());
  });

  it('that succeeds leaves no notice behind from a re-read that failed before it', async () => {
    mocks.data.mockRejectedValue(timeout());
    mount('/data');
    await waitFor(() => expect(errorTitle()).toBeTruthy());
    // The tab is left and returned to.
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    });
    await settled();

    mocks.data.mockResolvedValue('data');
    await userEvent.click(retryButton());
    expect(await screen.findByText('data page')).toBeTruthy();
    await settled();
    expect(notice()).toBeNull();
  });
});

describe('a first load that fails', () => {
  it.each(['en', 'es', 'pt-BR'] as const)(
    'shows the screen in %s, and retry loads the page',
    async (locale) => {
      mocks.locale.mockResolvedValue(locale);
      mocks.status.mockRejectedValue(timeout());
      mount();
      await waitFor(() => expect(errorTitle(locale)).toBeTruthy());
      expect(screen.queryByText('Something went wrong!')).toBeNull();

      await userEvent.click(retryButton(locale));
      await waitFor(() => expect(mocks.status).toHaveBeenCalledTimes(2));
      expect(errorTitle(locale)).toBeTruthy();

      mocks.status.mockResolvedValue(signedIn);
      await userEvent.click(retryButton(locale));
      expect(await screen.findByRole('textbox', { name: 'Score' })).toBeTruthy();
      expect(errorTitle(locale)).toBeNull();
    }
  );

  it.each([
    ['a failed load', '/data'],
    ['a page that cannot be drawn', '/broken'],
    ['a failed load in a sign-in journey', '/onboarding']
  ])('draws the public header and its controls for %s', async (_, path) => {
    if (path !== '/broken') mocks.data.mockRejectedValue(timeout());
    mount(path);
    await waitFor(() => expect(errorTitle()).toBeTruthy());

    expect(screen.getByRole('banner').textContent).toContain('Padel Friend');
    await waitFor(() => expect(drawsIcon('language')).toBe(true));
    expect(drawsIcon('theme')).toBe(true);
    // The header holds no refresh state: the card's button is the one retry.
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });

  it('gives the pages that follow their own controls back', async () => {
    mocks.data.mockRejectedValueOnce(timeout());
    mount('/data');
    await waitFor(() => expect(drawsIcon('language')).toBe(true));

    await userEvent.click(retryButton());
    expect(await screen.findByText('data page')).toBeTruthy();
    await waitFor(() => expect(drawsIcon('language')).toBe(false));
    expect(screen.queryByRole('banner')).toBeNull();
  });

  it('leaves the controls of a page with its own error screen as they are', async () => {
    mocks.access.mockRejectedValue(timeout());
    mount('/platform-admin/queue');
    await screen.findByRole('alert');

    expect(drawsIcon('language')).toBe(false);
  });

  it('has working language and theme controls when the root fails', async () => {
    mocks.locale.mockRejectedValue(timeout());
    mount();
    await waitFor(() => expect(errorTitle()).toBeTruthy());
    expect(screen.getByRole('banner').textContent).toContain('Padel Friend');

    await userEvent.selectOptions(control('language'), 'pt-BR');
    expect(errorTitle('pt-BR')).toBeTruthy();
    expect(document.documentElement.lang).toBe('pt-BR');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tema' }), 'dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    // Saved for the next load.
    expect(mocks.saveLocale).toHaveBeenCalledExactlyOnceWith({ data: 'pt-BR' });
    expect(mocks.saveTheme).toHaveBeenCalledExactlyOnceWith({ data: 'dark' });
  });

  it('shows its own translated document when the root fails, and retry loads the page', async () => {
    // What the server rendered: no root context to read the language from.
    document.documentElement.lang = 'es';
    mocks.locale.mockRejectedValue(timeout());
    mount();
    await waitFor(() => expect(errorTitle('es')).toBeTruthy());
    expect(document.documentElement.lang).toBe('es');
    // The root route's own head, once each.
    const tags = [
      'meta[charset]',
      'meta[name="viewport"]',
      'title',
      'link[rel="manifest"]',
      'link[rel="icon"]',
      'link[rel="apple-touch-icon"]'
    ];
    expect(tags.map((tag) => [tag, document.querySelectorAll(tag).length])).toEqual(
      tags.map((tag) => [tag, 1])
    );

    mocks.locale.mockResolvedValue('es');
    await userEvent.click(retryButton('es'));
    expect(await screen.findByRole('textbox', { name: 'Score' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('es');
    expect(screen.getByRole('combobox', { name: createI18n('es').t('language') })).toBeTruthy();
  });
});
