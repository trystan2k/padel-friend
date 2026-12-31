import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { testSupabaseConfig } from './test-supabase-config';
import { E2E_WEB_PUSH_ENV } from '../scripts/e2e-build-env.mjs';
import { waitForHydratedPage } from './auth-helpers';
import { controlledByBuiltWorker } from './service-worker-helpers';
import en from '../src/locales/en/translation.json' with { type: 'json' };

// UI flows run against deterministic Notification/PushManager mocks (a mock never talks to a real
// push service); the registry round-trips through the real server functions and database. One case
// at the end registers the real built service worker and reads the real PushManager.
//
// Worker churn (PAF-175): every mocked case blocks native workers (the mock container replaces
// navigator.serviceWorker), so the only real install is the final case; it waits for the activated,
// controlled built worker explicitly before reading PushManager.
const BASE_URL = 'http://127.0.0.1:4173';
const password = 'Password123!';
const config = localConfig();

test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(90_000);

type Permission = 'default' | 'granted' | 'denied';
type MockOptions = { permission?: Permission; requested?: Permission; ios?: boolean };
type Actor = { email: string; id: string; client: SupabaseClient };

const copy = en.push;
const deviceSwitch = (page: Page) =>
  page.getByRole('switch', { name: en.notificationPreferences.device });

async function installMocks(context: BrowserContext, options: MockOptions = {}) {
  await context.addInitScript(
    ({ permission, requested, ios, publicKey, origin }) => {
      // Context init scripts also run in about:blank and opaque frames, where localStorage throws a
      // SecurityError. Mock only the app origin; a storage failure there is a real defect, so it is
      // rethrown with its origin instead of being swallowed.
      if (location.origin !== origin) return;
      const storage = (() => {
        try {
          return window.localStorage;
        } catch (cause) {
          throw new Error('Push mock storage unavailable at ' + location.origin, { cause });
        }
      })();
      // Permission persists across reloads like a real browser; each context is its own device.
      const state = {
        permission: storage.getItem('fakePermission') ?? permission,
        permissionRequests: 0,
        subscribeCalls: 0,
        failNextSubscribe: false
      };
      Object.defineProperty(window, '__push', { value: state });
      Object.defineProperty(Notification, 'permission', {
        configurable: true,
        get: () => state.permission
      });
      Notification.requestPermission = () => {
        state.permissionRequests += 1;
        state.permission = requested;
        storage.setItem('fakePermission', requested);
        return Promise.resolve(requested);
      };
      if (ios) {
        Object.defineProperty(navigator, 'userAgent', {
          configurable: true,
          get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15'
        });
        Reflect.deleteProperty(window, 'PushManager');
      }
      const toBytes = (value: string) =>
        Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const toBase64Url = (bytes: Uint8Array) =>
        btoa(String.fromCharCode(...bytes))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '');
      const build = (stored: { endpoint: string; p256dh: string; auth: string }) => ({
        endpoint: stored.endpoint,
        expirationTime: null,
        options: { applicationServerKey: toBytes(publicKey).buffer },
        unsubscribe: async () => {
          storage.removeItem('fakeSubscription');
          return true;
        },
        toJSON: () => ({
          endpoint: stored.endpoint,
          expirationTime: null,
          keys: { p256dh: stored.p256dh, auth: stored.auth }
        })
      });
      const current = () => {
        const raw = storage.getItem('fakeSubscription');
        return raw ? build(JSON.parse(raw)) : null;
      };
      const pushManager = {
        getSubscription: async () => current(),
        subscribe: async () => {
          state.subscribeCalls += 1;
          if (state.failNextSubscribe) {
            state.failNextSubscribe = false;
            throw new Error('push service unavailable');
          }
          const p256dh = crypto.getRandomValues(new Uint8Array(65));
          p256dh[0] = 4;
          const stored = {
            endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/' + crypto.randomUUID(),
            p256dh: toBase64Url(p256dh),
            auth: toBase64Url(crypto.getRandomValues(new Uint8Array(16)))
          };
          storage.setItem('fakeSubscription', JSON.stringify(stored));
          return build(stored);
        }
      };
      const container = {
        controller: null,
        ready: Promise.resolve({ pushManager }),
        register: () => new Promise(() => undefined),
        getRegistration: async () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined
      };
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container });
    },
    {
      permission: options.permission ?? 'default',
      requested: options.requested ?? 'granted',
      ios: options.ios ?? false,
      publicKey: E2E_WEB_PUSH_ENV.WEB_PUSH_VAPID_PUBLIC_KEY,
      origin: BASE_URL
    }
  );
}

const counters = (page: Page) =>
  page.evaluate(() => {
    const state = Reflect.get(window, '__push');
    return { requests: state.permissionRequests, subscribes: state.subscribeCalls };
  });

async function activeDevices(actor: Actor) {
  const result = await actor.client.rpc('reconcile_my_push_devices', {
    p_current_endpoint: null,
    p_locale: null
  });
  expect(result.error).toBeNull();
  return result.data ?? [];
}

async function openPreferences(page: Page, actor: Actor, locale = 'en') {
  await signIn(page, actor);
  // Login labels are asserted in English; the translated locale applies from the next navigation.
  await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }]);
  await page.goto('/notifications/preferences');
  await waitForHydratedPage(page);
}

test.describe('mocked browser capabilities', () => {
  test.use({ serviceWorkers: 'block' });

  test('the switch opens setup, Turn on prompts once, registers the device, and reload reconciles from the registry', async ({
    browser
  }) => {
    const actor = await createActor();
    const context = await browser.newContext({ serviceWorkers: 'block' });
    try {
      await installMocks(context);
      const page = await context.newPage();
      await openPreferences(page, actor);
      await expect(deviceSwitch(page)).toBeEnabled();
      await deviceSwitch(page).focus();
      await page.keyboard.press('Space');
      await expect(page).toHaveURL(/\/notifications\/push$/);
      await expect(page.getByRole('heading', { name: copy.setup.title })).toBeVisible();
      // Neither opening settings nor the setup screen asks for permission.
      expect(await counters(page)).toEqual({ requests: 0, subscribes: 0 });
      // Busy while the device is still being read, and `press` does not wait for that to end.
      const turnOn = page.getByRole('button', { name: copy.setup.turnOn });
      await expect(turnOn).toBeEnabled();
      await turnOn.press('Enter');
      await expect(page).toHaveURL(/\/notifications\/preferences$/);
      await expect(deviceSwitch(page)).toBeChecked();
      await expect(page.getByText(copy.setup.done, { exact: true })).toHaveCount(1);
      await expect(page.getByRole('button', { name: copy.test.title })).toBeVisible();
      expect(await counters(page)).toEqual({ requests: 1, subscribes: 1 });
      expect(await activeDevices(actor)).toHaveLength(1);

      await page.reload();
      await waitForHydratedPage(page);
      await expect(deviceSwitch(page)).toBeChecked();
      // Permission is already granted after reload: no second prompt.
      expect(await counters(page)).toEqual({ requests: 0, subscribes: 0 });

      // Turning it off retires this device only.
      await deviceSwitch(page).click();
      await expect(deviceSwitch(page)).not.toBeChecked();
      await expect(deviceSwitch(page)).toHaveAccessibleDescription(copy.state.deviceDisabled);
      await expect.poll(async () => (await activeDevices(actor)).length).toBe(0);
    } finally {
      await context.close();
    }
  });
});

test.describe('real service worker registration', () => {
  test.use({ serviceWorkers: 'allow' });

  test('reads the real PushManager through the registered worker without prompting', async ({
    browser
  }) => {
    const actor = await createActor();
    const context = await browser.newContext({ serviceWorkers: 'allow' });
    try {
      const page = await context.newPage();
      await signIn(page, actor);
      await controlledByBuiltWorker(page);
      await page.goto('/notifications/preferences');
      await waitForHydratedPage(page);
      const registration = await page.evaluate(async () => {
        const ready = await navigator.serviceWorker.ready;
        return {
          scope: new URL(ready.scope).pathname,
          subscription: await ready.pushManager.getSubscription()
        };
      });
      expect(registration).toEqual({ scope: '/', subscription: null });
      // The headless browser decides the real permission; the switch must mirror it without prompting.
      const permission = await page.evaluate(() => Notification.permission);
      // Blocked stays reachable: the switch opens the guide.
      await expect(deviceSwitch(page)).toHaveAccessibleDescription(
        permission === 'denied' ? copy.state.denied : copy.state.ready
      );
      await expect(deviceSwitch(page)).not.toBeChecked();
      await expect(deviceSwitch(page)).toBeEnabled();
      expect(await page.evaluate(() => Notification.permission)).toBe(permission);
      expect(await activeDevices(actor)).toHaveLength(0);
    } finally {
      await context.close();
    }
  });
});

async function createActor(): Promise<Actor> {
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const email = `push-${crypto.randomUUID()}@test.local`;
  const signup = await client.auth.signUp({ email, password });
  if (signup.error || !signup.data.session || !signup.data.user)
    throw new Error(`Could not create local E2E actor: ${signup.error?.message ?? 'no session'}`);
  const session = await client.auth.setSession(signup.data.session);
  if (session.error) throw session.error;
  const onboarded = await client.rpc('onboard_player', {
    p_display_name: `Push ${crypto.randomUUID().slice(0, 8)}`,
    p_preferred_side: 'EITHER',
    p_initial_level: 3.2
  });
  if (onboarded.error) throw onboarded.error;
  return { email, id: signup.data.user.id, client };
}

async function signIn(page: Page, actor: { email: string }): Promise<void> {
  await page.context().addCookies([
    { name: 'locale', value: 'en', url: BASE_URL },
    { name: 'theme', value: 'light', url: BASE_URL }
  ]);
  await page.goto('/login');
  await waitForHydratedPage(page);
  await page.getByLabel(en.auth.loginEmailLabel).fill(actor.email);
  await page.getByLabel(en.auth.loginPasswordLabel, { exact: true }).fill(password);
  await page.getByRole('button', { name: en.auth.loginSubmit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await waitForHydratedPage(page);
}

function localConfig() {
  return testSupabaseConfig();
}
