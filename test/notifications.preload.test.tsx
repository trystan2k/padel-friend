/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import en from '../src/locales/en/translation.json';
import { createI18n } from '../src/i18n/config';

const mocks = vi.hoisted(() => ({ get: vi.fn<() => Promise<unknown>>() }));
vi.mock('../src/features/notifications/notifications.functions', () => ({
  getMyNotificationPreferences: mocks.get,
  saveMyNotificationPreferences: vi.fn<() => Promise<unknown>>()
}));
vi.mock('../src/features/notifications/use-push-device', () => ({
  usePushDevice: () => ({
    controller: {},
    snapshot: { status: 'enabled', pending: null, otherDevices: 0 }
  })
}));
import { toPreferences } from '../src/features/notifications/use-preference-saves';
import { Route as SettingsRoute } from '../src/routes/_protected.notifications.preferences';

afterEach(cleanup);

it('shows push on after setup, also when the settings link was preloaded before', async () => {
  const root = createRootRoute();
  // As the generated route tree does it.
  const options = {
    id: '/notifications/preferences',
    path: '/notifications/preferences',
    getParentRoute: () => root
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- file route ids come from the generated tree
  const settings = SettingsRoute.update(options as never);
  const router = createRouter({
    routeTree: root.addChildren([settings]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    // As in src/router.tsx: links preload on hover and focus.
    defaultPreload: 'intent'
  });
  await router.load();
  mocks.get.mockResolvedValue(toPreferences(null));
  // What hovering the settings link does.
  await router.preloadRoute({ to: '/notifications/preferences' });
  // Setup turns push on.
  mocks.get.mockResolvedValue({ ...toPreferences(null), push_enabled: true });

  render(
    <I18nextProvider i18n={createI18n('en')}>
      <RouterProvider router={router} />
    </I18nextProvider>
  );
  await act(() => router.navigate({ to: '/notifications/preferences' }));

  const device = await screen.findByRole('switch', { name: en.notificationPreferences.device });
  expect(device.getAttribute('aria-checked')).toBe('true');
});
