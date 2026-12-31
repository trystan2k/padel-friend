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

// The app's own root and sign-in guard in a real router, with the server functions they read.
const mocks = vi.hoisted(() => ({
  status: vi.fn<() => Promise<unknown>>(),
  locale: vi.fn<() => Promise<string>>(),
  session: vi.fn<() => Promise<unknown>>()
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
  saveLocale: async () => undefined
}));
vi.mock('../src/features/theme/theme.functions', () => ({
  getInitialTheme: async () => 'light',
  saveTheme: async () => undefined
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
const publicPage = (path: '/other' | '/login' | '/onboarding') =>
  createRoute({
    getParentRoute: () => (path === '/other' ? ProtectedRoute : RootRoute),
    path,
    component: () => <p>at {path}</p>
  });
const routeTree = RootRoute.addChildren([
  ProtectedRoute.addChildren([pageRoute, publicPage('/other')]),
  publicPage('/login'),
  publicPage('/onboarding')
]);

function mount() {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/page'] }),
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

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn<() => void>());
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mocks.status.mockReset().mockResolvedValue(signedIn);
  mocks.locale.mockReset().mockResolvedValue('en');
  mocks.session.mockReset().mockResolvedValue(sessionOf('player-1'));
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

  it('shows its own translated document when the root fails, and retry loads the page', async () => {
    // What the server rendered: no root context to read the language from.
    document.documentElement.lang = 'es';
    mocks.locale.mockRejectedValue(timeout());
    mount();
    await waitFor(() => expect(errorTitle('es')).toBeTruthy());
    expect(document.documentElement.lang).toBe('es');

    mocks.locale.mockResolvedValue('es');
    await userEvent.click(retryButton('es'));
    expect(await screen.findByRole('textbox', { name: 'Score' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('es');
    expect(screen.getByRole('combobox', { name: createI18n('es').t('language') })).toBeTruthy();
  });
});
