/** @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Options = {
  beforeLoad: (args?: { location: { href: string } }) => Promise<unknown>;
  component: () => import('react').ReactNode;
};
const mocks = vi.hoisted(() => ({
  status: vi.fn<() => Promise<unknown>>(),
  locale: vi.fn<() => Promise<string>>(),
  theme: vi.fn<() => Promise<string>>(),
  /** The options the two layout routes were created with. */
  routes: {} as { root?: Options; layout?: Options }
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  Outlet: () => null,
  createRootRoute: (options: Options) => {
    mocks.routes.root = options;
    return { options };
  },
  createFileRoute: () => (options: Options) => {
    mocks.routes.layout = options;
    return { options, useRouteContext: () => 'player-1' };
  }
}));
vi.mock('../src/features/player/player.functions', () => ({ getOnboardingStatus: mocks.status }));
vi.mock('../src/i18n/locale.functions', () => ({
  getInitialLocale: mocks.locale,
  saveLocale: vi.fn<() => Promise<void>>()
}));
vi.mock('../src/features/theme/theme.functions', () => ({
  getInitialTheme: mocks.theme,
  saveTheme: vi.fn<() => Promise<void>>()
}));
vi.mock('../src/lib/use-auth-identity-guard', () => ({ useAuthIdentityGuard: () => {} }));
vi.mock('../src/features/app-shell/AppShell', () => ({ AppShell: () => null }));
vi.mock('../src/features/community/CommunitySwitcherSheet', () => ({
  CommunitySwitchStatus: () => null
}));
vi.mock('../src/features/matches/PlaceRequestsStates', () => ({
  PlaceRequestsPending: ({ children }: { children: import('react').ReactNode }) => children
}));
import '../src/routes/_protected';
import '../src/routes/__root';

const guard = () => mocks.routes.layout!.beforeLoad({ location: { href: '/matches' } });
const rootGuard = () => mocks.routes.root!.beforeLoad();
/** What `fetch` rejects with when no response arrives. */
const dropped = () => new TypeError('Failed to fetch');
const signedIn = { authenticated: true, userId: 'player-1', complete: true };

function mountLayout() {
  const Layout = mocks.routes.layout!.component;
  return render(<Layout />);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.appHydrated;
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = '';
});

describe('protected guard without a connection', () => {
  it('lets a mounted private view navigate when the request got no response', async () => {
    mountLayout();
    mocks.status.mockRejectedValue(dropped());
    await expect(guard()).resolves.toEqual({ authUserId: 'player-1' });
  });
  it('still redirects when the server says the session is gone', async () => {
    mountLayout();
    mocks.status.mockResolvedValue({ authenticated: false, userId: null, complete: false });
    await expect(guard()).rejects.toMatchObject({ options: { to: '/login' } });
  });
  // A link preload asks the server too, and can get an answer while the view stays mounted.
  it.each([
    ['onboarding', { authenticated: true, userId: 'player-1', complete: false }, '/onboarding'],
    ['log in', { authenticated: false, userId: null, complete: false }, '/login']
  ])('keeps redirecting to %s once the server has said so', async (_name, answer, to) => {
    mountLayout();
    mocks.status.mockResolvedValueOnce(answer).mockRejectedValue(dropped());
    await expect(guard()).rejects.toMatchObject({ options: { to } });
    await expect(guard()).rejects.toMatchObject({ options: { to } });
  });
  it('forgets the answer with the view', async () => {
    const view = mountLayout();
    mocks.status
      .mockResolvedValueOnce({ authenticated: true, userId: 'player-1', complete: false })
      .mockRejectedValue(dropped());
    await expect(guard()).rejects.toMatchObject({ options: { to: '/onboarding' } });
    view.unmount();
    await expect(guard()).rejects.toThrow('Failed to fetch');
    mountLayout();
    await expect(guard()).resolves.toEqual({ authUserId: 'player-1' });
  });
  it('does not tolerate an error the server answered with', async () => {
    mountLayout();
    mocks.status.mockRejectedValue(new Error('UNAUTHENTICATED'));
    await expect(guard()).rejects.toThrow('UNAUTHENTICATED');
  });
  it('never signs in a first load, or a view that has been left', async () => {
    mocks.status.mockRejectedValue(dropped());
    await expect(guard()).rejects.toThrow('Failed to fetch');
    mocks.status.mockResolvedValue(signedIn);
    mountLayout().unmount();
    mocks.status.mockRejectedValue(dropped());
    await expect(guard()).rejects.toThrow('Failed to fetch');
  });
});

describe('root guard without a connection', () => {
  it('keeps the rendered language and theme on a client navigation', async () => {
    document.documentElement.dataset.appHydrated = 'true';
    document.documentElement.dataset.theme = 'dark';
    document.documentElement.lang = 'es';
    mocks.locale.mockRejectedValue(dropped());
    await expect(rootGuard()).resolves.toEqual({ locale: 'es', theme: 'dark' });
  });
  it('keeps them for a server failure too, but never over a refusal', async () => {
    document.documentElement.dataset.appHydrated = 'true';
    document.documentElement.lang = 'es';
    mocks.locale.mockRejectedValue(new Error('OPERATION_FAILED'));
    await expect(rootGuard()).resolves.toEqual({ locale: 'es', theme: 'light' });
    mocks.locale.mockRejectedValue(new Error('FORBIDDEN'));
    await expect(rootGuard()).rejects.toThrow('FORBIDDEN');
  });
  it('fails before the app is hydrated', async () => {
    mocks.locale.mockRejectedValue(dropped());
    await expect(rootGuard()).rejects.toThrow('Failed to fetch');
  });
  it('fails on the server, where there is no document', async () => {
    mocks.locale.mockRejectedValue(dropped());
    vi.stubGlobal('document', undefined);
    await expect(rootGuard()).rejects.toThrow('Failed to fetch');
  });
});
