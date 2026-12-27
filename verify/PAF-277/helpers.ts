import { readFileSync } from 'node:fs';
import { waitForHydratedPage } from '../../e2e/auth-helpers';
import { expect } from '../../e2e/verify-fixture';
import type { Page } from '@playwright/test';
import { E2E_WEB_PUSH_ENV } from '../../scripts/e2e-build-env.mjs';
import { refusedRegistration } from './push-wire';

export const account = (name: string) => `verify.${name}@example.com`;

export const matchPath = (suffix: number) =>
  `/matches/27700000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;

export const copy = (locale: 'en' | 'es' | 'pt-BR') =>
  JSON.parse(
    readFileSync(new URL(`../../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
  );

export async function visit(page: Page, path: string) {
  await page.goto(path);
  await waitForHydratedPage(page);
}

export const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** Notification rows, in the whole page or in one group. */
export const rows = (scope: Page | ReturnType<typeof region>) =>
  scope.locator('[data-notification-id]');

/** The detail page of one row, which is where a push notification lands. */
export async function openDetail(page: Page, row: ReturnType<typeof rows>) {
  // An older notice is beyond the first page of the feed.
  const more = page.getByRole('button', { name: 'Load more' });
  await expect(rows(page).first()).toBeVisible();
  while ((await row.count()) === 0 && (await more.isVisible())) {
    const loaded = await rows(page).count();
    await more.click();
    await expect.poll(() => rows(page).count()).toBeGreaterThan(loaded);
  }
  await expect(row).toHaveCount(1);
  const id = await row.getAttribute('data-notification-id');
  expect(id, 'notification row').toBeTruthy();
  await visit(page, `/notifications/${id}`);
}

export async function expectNoOverflow(page: Page, name: string) {
  const previous = page.viewportSize()!;
  for (const width of [360, 390, 414]) {
    await page.setViewportSize({ width, height: previous.height });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `${name}: overflow at ${width}`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize(previous);
}

export type PushMode = 'ask' | 'blocked' | 'ios' | 'fail' | 'unsupported';

/**
 * Answers the server's push config read with "enabled" and the test key, which the preview has
 * turned off. Returns how many reads it has answered.
 */
async function stubPushConfig(page: Page) {
  let answered = 0;
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = await response.text();
    // The server function wire format: an object node lists its keys and value nodes.
    const config = /"k":\["enabled","publicKey"\],"v":\[[^\]]*\]/;
    if (!config.test(body)) return route.fulfill({ response, body });
    answered += 1;
    const values = [
      { t: 2, s: 2 },
      { t: 1, s: E2E_WEB_PUSH_ENV.WEB_PUSH_VAPID_PUBLIC_KEY }
    ];
    return route.fulfill({
      response,
      body: body.replace(config, `"k":["enabled","publicKey"],"v":${JSON.stringify(values)}`)
    });
  });
  return () => answered;
}

/**
 * Stands in for device registration only where the server refuses it because push is off, as on
 * the preview. A registration the server accepts, as on local, passes through untouched.
 */
export async function stubRefusedRegistration(page: Page) {
  const rewrite = refusedRegistration();
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const response = await route.fetch();
    const body = await response.text();
    return route.fulfill({ response, body: rewrite(route.request().postData() ?? '', body) });
  });
}

/**
 * Replaces the browser's push APIs on every later navigation of this page's context, and the
 * server's push config. The browser stubs follow `localStorage.verifyPushMode`, so one signed-in
 * page can show every state.
 */
export async function stubPushApis(page: Page) {
  const configReads = await stubPushConfig(page);
  await page.context().addInitScript((publicKey) => {
    if (!location.protocol.startsWith('http')) return;
    const storage = window.localStorage;
    const mode = storage.getItem('verifyPushMode') ?? 'ask';
    const state = {
      permission: mode === 'blocked' ? 'denied' : (storage.getItem('verifyPermission') ?? 'default'),
      permissionRequests: 0
    };
    Object.defineProperty(window, '__push', { value: state });
    Object.defineProperty(Notification, 'permission', {
      configurable: true,
      get: () => state.permission
    });
    Notification.requestPermission = () => {
      state.permissionRequests += 1;
      state.permission = 'granted';
      storage.setItem('verifyPermission', 'granted');
      return Promise.resolve('granted');
    };
    if (mode === 'ios')
      Object.defineProperty(navigator, 'userAgent', {
        configurable: true,
        get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15'
      });
    if (mode === 'ios' || mode === 'unsupported') Reflect.deleteProperty(window, 'PushManager');
    const bytes = (value: string) =>
      Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const encode = (value: Uint8Array) =>
      btoa(String.fromCharCode(...value))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    let subscription: unknown = null;
    const pushManager = {
      getSubscription: async () => subscription,
      subscribe: async () => {
        if (mode === 'fail') throw new Error('push service unavailable');
        const p256dh = crypto.getRandomValues(new Uint8Array(65));
        p256dh[0] = 4;
        const endpoint =
          'https://updates.push.services.mozilla.com/wpush/v2/' + crypto.randomUUID();
        const keys = {
          p256dh: encode(p256dh),
          auth: encode(crypto.getRandomValues(new Uint8Array(16)))
        };
        subscription = {
          endpoint,
          expirationTime: null,
          options: { applicationServerKey: bytes(publicKey).buffer },
          unsubscribe: async () => {
            subscription = null;
            return true;
          },
          toJSON: () => ({ endpoint, expirationTime: null, keys })
        };
        return subscription;
      }
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: null,
        ready: Promise.resolve({ pushManager }),
        register: () => new Promise(() => undefined),
        getRegistration: async () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined
      }
    });
  }, E2E_WEB_PUSH_ENV.WEB_PUSH_VAPID_PUBLIC_KEY);
  return { configReads };
}
