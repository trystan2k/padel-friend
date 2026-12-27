/** @vitest-environment jsdom */
import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSyncExternalStore } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import ptBR from '../src/locales/pt-BR/translation.json';
import { createI18n } from '../src/i18n/config';
import type { PushSnapshot, PushStatus } from '../src/features/notifications/push-controller';
import { resolveAppShell } from '../src/features/app-shell/app-shell';

const mocks = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const store = {
    snapshot: { status: 'loading', pending: null, otherDevices: 0 } as PushSnapshot,
    publish: (next: Partial<PushSnapshot>): void => {
      store.snapshot = { ...store.snapshot, ...next };
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }
  };
  return {
    store,
    controller: {
      getSnapshot: () => store.snapshot,
      enable: vi.fn<() => Promise<void>>(),
      reconcile: vi.fn<() => Promise<void>>()
    },
    get: vi.fn<() => Promise<unknown>>(),
    save: vi.fn<(input: { data: Record<string, boolean> }) => Promise<unknown>>(),
    navigate: vi.fn<(options: unknown) => Promise<void>>()
  };
});
vi.mock('../src/features/notifications/use-push-device', () => ({
  usePushDevice: () => ({
    controller: mocks.controller,
    snapshot: useSyncExternalStore(mocks.store.subscribe, () => mocks.store.snapshot)
  })
}));
vi.mock('../src/features/notifications/notifications.functions', () => ({
  getMyNotificationPreferences: mocks.get,
  saveMyNotificationPreferences: mocks.save
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: import('react').ComponentProps<'a'> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => mocks.navigate
}));
import { PushSetupPage } from '../src/features/notifications/PushSetupPage';
import { blockedPlatform } from '../src/features/notifications/PushBlockedGuide';
import {
  toPreferences,
  usePreferenceSaves
} from '../src/features/notifications/use-preference-saves';

const copy = en.push;
const SETTINGS = '/notifications/preferences';
const saved = {
  to: SETTINGS,
  replace: true,
  state: { pushTurnedOn: true }
};
const requestPermission = vi.fn<() => Promise<NotificationPermission>>();
let permission: NotificationPermission = 'default';

function mount(status: PushStatus, language: 'en' | 'es' | 'pt-BR' = 'en') {
  mocks.store.snapshot = { status, pending: null, otherDevices: 0 };
  return render(
    <I18nextProvider i18n={createI18n(language)}>
      <PushSetupPage />
    </I18nextProvider>
  );
}
const button = (name: string) => screen.getByRole('button', { name });
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const reaches = (status: PushStatus) => async () => mocks.store.publish({ status });
const click = (name: string) => userEvent.setup().click(button(name));

beforeEach(() => {
  permission = 'default';
  requestPermission.mockReset();
  vi.stubGlobal('Notification', {
    get permission() {
      return permission;
    },
    requestPermission
  });
  mocks.controller.enable.mockReset().mockImplementation(reaches('enabled'));
  mocks.controller.reconcile.mockReset().mockResolvedValue(undefined);
  mocks.get.mockReset().mockResolvedValue({ ...toPreferences(null), push_rankings: false });
  mocks.save.mockReset().mockResolvedValue({});
  mocks.navigate.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Typed as a Record so a new PushStatus fails the type check until it has a next step here.
const NEXT_STEP: Record<PushStatus, [heading: string | null, action: string | null]> = {
  loading: [copy.setup.title, copy.setup.turnOn],
  offline: [copy.setup.title, copy.setup.turnOn],
  permissionDefault: [copy.setup.title, copy.setup.turnOn],
  grantedNotSubscribed: [copy.setup.title, copy.setup.turnOn],
  expired: [copy.setup.title, copy.setup.turnOn],
  keyChanged: [copy.setup.title, copy.setup.turnOn],
  deviceDisabled: [copy.setup.title, copy.setup.turnOn],
  denied: [copy.blocked.title, copy.blocked.check],
  installRequired: [copy.install.title, null],
  unsupported: [copy.unavailable.title, null],
  configUnavailable: [copy.unavailable.title, null],
  subscriptionFailed: [copy.failed.title, copy.retry],
  saveFailed: [copy.failed.title, copy.retry],
  // Settings explains these two.
  enabled: [null, null],
  cleanupFailed: [null, null]
};
const isStatus = (key: string): key is PushStatus => key in NEXT_STEP;

describe('push setup screen', () => {
  const statuses = Object.keys(NEXT_STEP).filter(isStatus);
  const wayOut = () =>
    screen.queryAllByRole('link').filter((link) => link.getAttribute('href') === SETTINGS);
  // What the screen offers: its heading, its buttons, the ways back and where it redirected.
  const offered = () => ({
    heading: screen.queryByRole('heading', { level: 1 })?.textContent ?? null,
    buttons: screen.queryAllByRole('button').map((node) => node.textContent),
    ways: wayOut().length,
    redirect: mocks.navigate.mock.calls.map(([options]) => options)
  });

  it.each(statuses.filter((status) => NEXT_STEP[status][0] !== null))(
    'gives %s a next step without asking for permission',
    (status) => {
      const [heading, action] = NEXT_STEP[status];
      mount(status);
      // Every screen has a way out: the back chevron and an action.
      expect(offered()).toEqual({
        heading,
        buttons: action === null ? [] : [action],
        ways: 2,
        redirect: []
      });
      expect(mocks.controller.enable).not.toHaveBeenCalled();
      expect(requestPermission).not.toHaveBeenCalled();
    }
  );

  it.each(statuses.filter((status) => NEXT_STEP[status][0] === null))(
    'leaves for settings when the device is %s',
    (status) => {
      mount(status);
      expect(offered().redirect).toEqual([{ to: SETTINGS, replace: true }]);
      expect(requestPermission).not.toHaveBeenCalled();
    }
  );

  it('shows the real push titles as examples, with a clock hidden from assistive technology', () => {
    for (const [language, messages] of [
      ['en', en],
      ['es', es],
      ['pt-BR', ptBR]
    ] as const) {
      mount('permissionDefault', language);
      const preview = screen.getByRole('region', { name: messages.push.setup.preview });
      const scope = within(preview);
      expect(scope.getByText(messages.push.titles.match_registration_promoted)).toBeTruthy();
      expect(scope.getByText(messages.push.titles.result_review_needed)).toBeTruthy();
      expect(scope.getAllByText(messages.push.message.matches.body)).toHaveLength(2);
      for (const text of [messages.push.setup.previewTime, messages.push.setup.previewDate])
        expect(scope.getByText(text).getAttribute('aria-hidden')).toBe('true');
      expect(scope.queryByRole('link')).toBeNull();
      cleanup();
    }
  });

  it('turns push on, keeps the other choices and returns to settings', async () => {
    mount('permissionDefault');
    await click(copy.setup.turnOn);
    expect(mocks.controller.enable).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledWith({
      data: { ...toPreferences(null), push_rankings: false, push_enabled: true }
    });
    expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith(saved);
  });

  it('saves what is stored when push is turned on, not what was there on entry', async () => {
    mount('permissionDefault');
    mocks.get.mockResolvedValue({ ...toPreferences(null), push_leagues: false });
    await click(copy.setup.turnOn);
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith({
      data: { ...toPreferences(null), push_leagues: false, push_enabled: true }
    });
  });

  it('waits for a settings change still being saved', async () => {
    let finish: () => void = () => undefined;
    mocks.save.mockImplementationOnce(
      () => new Promise<void>((resolve) => void (finish = resolve))
    );
    const settings = renderHook(() => usePreferenceSaves(toPreferences(null)));
    act(() => settings.result.current.change({ push_matches: false }));
    settings.unmount();
    mount('permissionDefault');
    await click(copy.setup.turnOn);
    expect(mocks.get).not.toHaveBeenCalled();
    await act(async () => finish());
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(saved));
  });

  it('shows progress and cannot be pressed twice', async () => {
    let finish: () => void = () => undefined;
    mocks.controller.enable.mockImplementation(
      () => new Promise<void>((resolve) => void (finish = resolve))
    );
    mount('permissionDefault');
    await click(copy.setup.turnOn);
    const working = button(copy.setup.working);
    expect(working.getAttribute('aria-busy')).toBe('true');
    await userEvent.setup().click(working);
    expect(mocks.controller.enable).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });

  it('stays and explains when the permission question is dismissed', async () => {
    mocks.controller.enable.mockImplementation(reaches('permissionDefault'));
    mount('permissionDefault');
    await click(copy.setup.turnOn);
    expect(screen.getByRole('alert').textContent).toContain(copy.setup.dismissed);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('disables Turn on with a notice while offline', async () => {
    mount('offline');
    expect(screen.getByText(copy.setup.offline)).toBeTruthy();
    await click(copy.setup.turnOn);
    expect(mocks.controller.enable).not.toHaveBeenCalled();
  });

  it('moves focus to the heading of the screen that replaces the button', async () => {
    mocks.controller.enable.mockImplementation(reaches('subscriptionFailed'));
    mount('permissionDefault');
    await click(copy.setup.turnOn);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect(screen.getByText(copy.failed.subscription)).toBeTruthy();
    mocks.controller.enable.mockImplementation(reaches('enabled'));
    await click(copy.retry);
    expect(mocks.navigate).toHaveBeenCalledWith(saved);
  });

  it('retries only the save when the device is registered but the choice was not stored', async () => {
    mocks.save.mockRejectedValueOnce(new Error('offline'));
    mount('permissionDefault');
    await click(copy.setup.turnOn);
    expect(screen.getByText(copy.failed.save)).toBeTruthy();
    expect(mocks.navigate).not.toHaveBeenCalled();
    await click(copy.retry);
    expect(mocks.controller.enable).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith(saved);
  });
});

describe('blocked guide', () => {
  it('lists three steps in order and says that notices stay in the app', () => {
    mount('denied');
    const list = screen.getByRole('list');
    expect(list.tagName).toBe('OL');
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(list).queryAllByRole('link')).toEqual([]);
    expect(screen.getByText(copy.inApp.untilThen)).toBeTruthy();
  });

  it('says it is still blocked on Check again, without asking', async () => {
    permission = 'denied';
    mount('denied');
    await click(copy.blocked.check);
    expect(screen.getByRole('alert').textContent).toContain(copy.blocked.still);
    expect(mocks.controller.reconcile).not.toHaveBeenCalled();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('announces still blocked again on every Check again', async () => {
    permission = 'denied';
    mount('denied');
    await click(copy.blocked.check);
    const first = screen.getByRole('alert');
    await click(copy.blocked.check);
    // A new live region is what makes a screen reader speak the same words again.
    expect(screen.getByRole('alert')).not.toBe(first);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('completes setup on Check again once the browser allows notifications', async () => {
    mount('denied');
    permission = 'granted';
    mocks.controller.reconcile.mockImplementation(reaches('grantedNotSubscribed'));
    await click(copy.blocked.check);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(saved));
    expect(mocks.controller.enable).toHaveBeenCalledTimes(1);
  });

  it('completes setup when the player returns after unblocking', async () => {
    mount('denied');
    act(() => mocks.store.publish({ status: 'grantedNotSubscribed' }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(saved));
  });

  it('only offers Turn on when the permission was reset to ask again', async () => {
    mount('denied');
    act(() => mocks.store.publish({ status: 'permissionDefault' }));
    expect(title()).toBe(copy.setup.title);
    expect(mocks.controller.enable).not.toHaveBeenCalled();
  });

  it.each([
    ['ios', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)'],
    ['android', 'Mozilla/5.0 (Linux; Android 15) Chrome'],
    ['desktop', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari'],
    ['other', 'Mozilla/5.0 (Unknown)']
  ] as const)('words the steps for %s', (platform, userAgent) => {
    const navigatorLike = { userAgent, platform: '', maxTouchPoints: 0 };
    expect(
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only what detection reads
      blockedPlatform({ navigator: navigatorLike, matchMedia: undefined } as unknown as Window)
    ).toBe(platform);
  });
});

describe('push setup route', () => {
  it('has no tab bar', () => {
    expect(resolveAppShell('/notifications/push').visible).toBe(false);
  });
});
