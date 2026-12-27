/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSyncExternalStore } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import ptBR from '../src/locales/pt-BR/translation.json';
import { createI18n } from '../src/i18n/config';
import type { PushSnapshot, PushStatus } from '../src/features/notifications/push-controller';
import { deviceRow } from '../src/features/notifications/push-device-row';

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
      disableDevice: vi.fn<() => Promise<void>>(),
      reconcile: vi.fn<() => Promise<void>>()
    },
    save: vi.fn<(input: { data: Record<string, boolean> }) => Promise<unknown>>()
  };
});
vi.mock('../src/features/notifications/use-push-device', () => ({
  usePushDevice: () => ({
    controller: mocks.controller,
    snapshot: useSyncExternalStore(mocks.store.subscribe, () => mocks.store.snapshot)
  })
}));
vi.mock('../src/features/notifications/notifications.functions', () => ({
  saveMyNotificationPreferences: mocks.save
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: import('react').ReactNode }) => <a href="/back">{children}</a>
}));
import { NotificationPreferencesPage } from '../src/features/notifications/NotificationPreferencesPage';

const copy = en.notificationPreferences;
const state = en.push.state;
const row = {
  push_enabled: true,
  push_community: true,
  push_matches: true,
  push_results: true,
  push_rankings: true,
  push_leagues: true,
  push_requests: true,
  critical_in_app_enabled: true,
  updated_at: '2026-10-15T00:00:00.000Z'
};

function mount(status: PushStatus, pushEnabled = true, extra: Partial<PushSnapshot> = {}) {
  mocks.store.snapshot = { status, pending: null, otherDevices: 0, ...extra };
  return render(
    <I18nextProvider i18n={createI18n('en')}>
      <NotificationPreferencesPage initial={{ ...row, push_enabled: pushEnabled }} />
    </I18nextProvider>
  );
}
const device = () => screen.getByRole('switch', { name: copy.device });
const meta = () =>
  document.getElementById(device().getAttribute('aria-describedby') ?? '')?.textContent;
const enableSucceeds = () =>
  mocks.controller.enable.mockImplementation(async () =>
    mocks.store.publish({ status: 'enabled' })
  );

beforeEach(() => {
  mocks.controller.enable.mockReset().mockResolvedValue(undefined);
  mocks.controller.disableDevice.mockReset().mockResolvedValue(undefined);
  mocks.controller.reconcile.mockReset().mockResolvedValue(undefined);
  mocks.save.mockReset().mockResolvedValue(row);
});
afterEach(cleanup);

// Typed as a Record so a new PushStatus fails the type check until it gets a row here.
const EXPECTED: Record<PushStatus, [disabled: boolean, reason: string]> = {
  loading: [true, state.loading],
  configUnavailable: [true, state.configUnavailable],
  unsupported: [true, state.unsupported],
  installRequired: [false, state.installRequired],
  offline: [true, state.offline],
  permissionDefault: [false, state.ready],
  denied: [true, state.denied],
  grantedNotSubscribed: [false, state.ready],
  enabled: [false, state.ready],
  expired: [false, state.expired],
  keyChanged: [false, state.keyChanged],
  subscriptionFailed: [false, state.subscriptionFailed],
  saveFailed: [false, state.saveFailed],
  cleanupFailed: [true, state.cleanupFailed],
  deviceDisabled: [false, state.deviceDisabled]
};
const isStatus = (key: string): key is PushStatus => key in EXPECTED;
const STATUSES = Object.keys(EXPECTED).filter(isStatus);

describe('device row', () => {
  it('is on only when this device is registered and the account wants push', () => {
    for (const status of STATUSES)
      for (const pushEnabled of [true, false])
        expect(deviceRow(status, pushEnabled).checked).toBe(status === 'enabled' && pushEnabled);
  });

  it.each(STATUSES)('shows the reason and availability for %s', (status) => {
    const [disabled, reason] = EXPECTED[status];
    mount(status);
    expect(meta()).toBe(reason);
    expect(device().getAttribute('aria-disabled') === 'true').toBe(disabled);
    expect(device().getAttribute('aria-checked')).toBe(String(status === 'enabled'));
  });
});

describe('device switch', () => {
  it('registers this device and saves push_enabled only once registration succeeds', async () => {
    enableSucceeds();
    mount('permissionDefault', false);
    await userEvent.setup().click(device());
    expect(mocks.controller.enable).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(device().getAttribute('aria-checked')).toBe('true'));
    expect(mocks.save.mock.calls.map(([input]) => input.data['push_enabled'])).toEqual([true]);
  });

  it('does not save the account choice when the device cannot be registered', async () => {
    mocks.controller.enable.mockImplementation(async () =>
      mocks.store.publish({ status: 'subscriptionFailed' })
    );
    mount('grantedNotSubscribed', false);
    await userEvent.setup().click(device());
    expect(await screen.findByRole('button', { name: en.push.retry })).toBeTruthy();
    expect(mocks.save).not.toHaveBeenCalled();
    expect(device().getAttribute('aria-checked')).toBe('false');
    expect(screen.getAllByRole('status').map((node) => node.textContent)).toContain(
      state.subscriptionFailed
    );
  });

  it('only saves the account choice when the device is already registered', async () => {
    mount('enabled', false);
    await userEvent.setup().click(device());
    expect(mocks.controller.enable).not.toHaveBeenCalled();
    await waitFor(() => expect(device().getAttribute('aria-checked')).toBe('true'));
  });

  it('turns off this device only, leaving the account choice for other devices', async () => {
    mount('enabled', true, { otherDevices: 2 });
    expect(screen.getByText('2 other devices are registered for Web Push.')).toBeTruthy();
    await userEvent.setup().click(device());
    expect(mocks.controller.disableDevice).toHaveBeenCalledTimes(1);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('shows the install steps instead of registering when the app must be installed', async () => {
    mount('installRequired');
    expect(screen.queryByRole('heading', { name: en.pwa.install.title })).toBeNull();
    await userEvent.setup().click(device());
    expect(await screen.findByRole('heading', { name: en.pwa.install.title })).toBeTruthy();
    expect(mocks.controller.enable).not.toHaveBeenCalled();
  });

  it('is busy and ignores input while the device change runs', async () => {
    mount('permissionDefault', true, { pending: 'enabling' });
    expect(device().getAttribute('aria-busy')).toBe('true');
    await userEvent.setup().click(device());
    expect(mocks.controller.enable).not.toHaveBeenCalled();
  });

  it.each([
    ['subscriptionFailed', 'enable'],
    ['saveFailed', 'enable'],
    ['cleanupFailed', 'disableDevice'],
    ['configUnavailable', 'reconcile']
  ] as const)('retries %s and keeps focus on the switch', async (status, method) => {
    mount(status);
    await userEvent.setup().click(screen.getByRole('button', { name: en.push.retry }));
    expect(mocks.controller[method]).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(device());
  });

  it('follows a permission revoked while the page is open', () => {
    mount('enabled');
    act(() => mocks.store.publish({ status: 'denied' }));
    expect(device().getAttribute('aria-checked')).toBe('false');
    expect(meta()).toBe(state.denied);
    expect(screen.getByText(copy.appliesWhenOn)).toBeTruthy();
  });
});

describe('push locale parity', () => {
  it('has a line for every device state in en, pt-BR and es', () => {
    const keys = [...STATUSES.filter((status) => EXPECTED[status][1] !== state.ready), 'ready'];
    for (const locale of [en, es, ptBR])
      expect(Object.keys(locale.push.state).sort()).toEqual(
        keys.filter((key) => key !== 'permissionDefault').sort()
      );
  });
});
