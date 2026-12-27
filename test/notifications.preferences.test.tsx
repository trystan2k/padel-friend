/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../src/locales/en/translation.json';
import { createI18n } from '../src/i18n/config';
import type { getMyNotificationPreferences } from '../src/features/notifications/notifications.functions';

const mocks = vi.hoisted(() => ({
  get: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  save: vi.fn<(input: { data: Record<string, boolean> }) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>()
}));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: mocks.invalidate }),
  useNavigate: () => vi.fn<() => Promise<void>>(),
  useRouterState: () => undefined,
  Link: ({ children, to, ...props }: import('react').ComponentProps<'a'> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  )
}));
vi.mock('../src/features/notifications/notifications.functions', () => ({
  getMyNotificationPreferences: mocks.get,
  saveMyNotificationPreferences: mocks.save
}));
vi.mock('../src/features/notifications/use-push-device', () => ({
  usePushDevice: () => ({
    controller: {},
    snapshot: { status: 'enabled', pending: null, otherDevices: 0 }
  })
}));
import { NotificationPreferencesPage } from '../src/features/notifications/NotificationPreferencesPage';
import { Route as NotificationPreferencesRoute } from '../src/routes/_protected.notifications.preferences';

// Rendered strings are asserted against the REAL en locale resource below, so
// any hardcoded copy in the component breaks these expectations.
const copy = en.notificationPreferences;
const loadCopy = en.notifications;
const names = copy.categories;
const defaults = {
  push_enabled: false,
  push_community: true,
  push_matches: true,
  push_results: true,
  push_rankings: true,
  push_leagues: true,
  push_requests: true
};
const fullRow: NonNullable<Awaited<ReturnType<typeof getMyNotificationPreferences>>> = {
  ...defaults,
  critical_in_app_enabled: true,
  updated_at: '2026-10-15T00:00:00.000Z'
};

function mount(initial: Awaited<ReturnType<typeof getMyNotificationPreferences>> = fullRow) {
  return render(
    <I18nextProvider i18n={createI18n('en')}>
      <NotificationPreferencesPage initial={initial} />
    </I18nextProvider>
  );
}

type RouteErrorProps = { error: Error; reset: () => void };

function isRouteErrorComponent(value: unknown): value is ComponentType<RouteErrorProps> {
  return typeof value === 'function';
}

function routeErrorComponent(route: unknown): ComponentType<RouteErrorProps> {
  const options =
    typeof route === 'object' && route !== null ? Reflect.get(route, 'options') : null;
  const errorComponent: unknown =
    typeof options === 'object' && options !== null ? Reflect.get(options, 'errorComponent') : null;
  if (!isRouteErrorComponent(errorComponent)) throw new Error('Route has no error component');
  return errorComponent;
}

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: online });
}

const toggle = (name: string) => screen.getByRole('switch', { name });
const checked = (name: string) => toggle(name).getAttribute('aria-checked');
const sent = () => mocks.save.mock.calls.map(([input]) => input.data);
const announced = () => screen.getAllByRole('status').map((node) => node.textContent);

/** Holds each save until the test settles it, in call order. */
function holdSaves() {
  const held: { resolve: () => void; reject: () => void }[] = [];
  mocks.save.mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        held.push({
          resolve: () => resolve(fullRow),
          reject: () => reject(new Error('save failed'))
        });
      })
  );
  return held;
}

beforeEach(() => {
  mocks.get.mockReset();
  mocks.save.mockReset().mockResolvedValue(fullRow);
  mocks.invalidate.mockReset().mockResolvedValue(undefined);
  setOnline(true);
});
afterEach(cleanup);

describe('notification settings page', () => {
  it('groups the switches like the inbox, each with a name and description', () => {
    mount();

    expect(screen.getByRole('heading', { level: 1, name: copy.title })).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.back }).getAttribute('href')).toBe(
      '/notifications'
    );
    const groups = [
      [copy.needsYou, ['results', 'requests']],
      [copy.goodToKnow, ['matches', 'community', 'leagues', 'rankings']]
    ] as const;
    for (const [title, keys] of groups) {
      const region = screen.getByRole('region', { name: title });
      expect(
        within(region)
          .getAllByRole('switch')
          .map((node) => node.getAttribute('aria-labelledby'))
          .map((id) => document.getElementById(id ?? '')?.textContent)
      ).toEqual(keys.map((key) => names[key]));
      for (const key of keys) {
        const hint = toggle(names[key]).getAttribute('aria-describedby');
        expect(document.getElementById(hint ?? '')?.textContent).toBe(copy.categoryHelp[key]);
      }
    }
    expect(screen.getAllByRole('switch')).toHaveLength(7);
    expect(screen.getByText(copy.footer)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows stored values, and the defaults without a row', () => {
    mount({ ...fullRow, push_requests: false, push_leagues: false });
    expect(checked(names.requests)).toBe('false');
    expect(checked(names.leagues)).toBe('false');
    expect(checked(names.matches)).toBe('true');
    cleanup();

    mount(null);
    for (const name of Object.values(names)) expect(checked(name)).toBe('true');
    // Categories stay usable while push is off, and say when they apply.
    expect(toggle(names.results).getAttribute('aria-disabled')).toBeNull();
    expect(screen.getByText(copy.appliesWhenOn)).toBeTruthy();
  });

  it('saves a change at once by keyboard, showing saving and then announcing it once', async () => {
    const held = holdSaves();
    const user = userEvent.setup();
    mount();

    toggle(names.requests).focus();
    await user.keyboard(' ');
    expect(sent()).toEqual([{ ...defaults, push_requests: false }]);
    expect(toggle(names.requests).getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(toggle(names.requests));
    expect(announced()).not.toContain(copy.saved);

    await act(async () => held[0]?.resolve());
    expect(toggle(names.requests).getAttribute('aria-busy')).toBeNull();
    expect(announced().filter((text) => text === copy.saved)).toHaveLength(1);
    expect(document.activeElement).toBe(toggle(names.requests));
  });

  it('sends one request at a time with the latest values, so quick changes both persist', async () => {
    const held = holdSaves();
    const user = userEvent.setup();
    mount();

    await user.click(toggle(names.requests));
    await user.click(toggle(names.matches));
    await user.click(toggle(names.community));
    expect(mocks.save).toHaveBeenCalledTimes(1);

    await act(async () => held[0]?.resolve());
    expect(sent()[1]).toEqual({
      ...defaults,
      push_requests: false,
      push_matches: false,
      push_community: false
    });
    expect(announced()).not.toContain(copy.saved);
    await act(async () => held[1]?.resolve());
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(announced()).toContain(copy.saved);
  });

  it('returns every unsaved switch to the stored value and retries the same changes', async () => {
    const held = holdSaves();
    const user = userEvent.setup();
    mount();

    await user.click(toggle(names.results));
    await act(async () => held[0]?.resolve());
    await user.click(toggle(names.requests));
    await user.click(toggle(names.rankings));
    await act(async () => held[1]?.reject());

    // The first change was stored; the two after it were not.
    expect(checked(names.results)).toBe('false');
    expect(checked(names.requests)).toBe('true');
    expect(checked(names.rankings)).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain(copy.error);
    expect(announced()).not.toContain(copy.saved);

    await user.click(screen.getByRole('button', { name: copy.retry }));
    expect(sent().at(-1)).toEqual({
      ...defaults,
      push_results: false,
      push_requests: false,
      push_rankings: false
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(toggle(names.requests));
    await act(async () => held.at(-1)?.resolve());
    expect(checked(names.requests)).toBe('false');
    expect(announced()).toContain(copy.saved);
  });

  it('disables the switches with a notice while offline and recovers on reconnect', async () => {
    setOnline(false);
    mount();

    expect(screen.getByText(copy.offline)).toBeTruthy();
    for (const node of screen.getAllByRole('switch'))
      expect(node.getAttribute('aria-disabled')).toBe('true');
    await userEvent.setup().click(toggle(names.matches));
    expect(mocks.save).not.toHaveBeenCalled();

    setOnline(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(screen.queryByText(copy.offline)).toBeNull());
    expect(toggle(names.matches).getAttribute('aria-disabled')).toBeNull();
  });

  it('load errors report a load failure with retry that refetches the loader, never a save failure', async () => {
    const ErrorState = routeErrorComponent(NotificationPreferencesRoute);
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <ErrorState error={new Error('load failed')} reset={vi.fn<() => void>()} />
      </I18nextProvider>
    );

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(loadCopy.error);
    expect(screen.getByRole('link', { name: copy.back }).getAttribute('href')).toBe(
      '/notifications'
    );
    await userEvent.setup().click(screen.getByRole('button', { name: loadCopy.retry }));
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledTimes(1));
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
  });
});
