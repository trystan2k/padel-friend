import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { testSupabaseConfig } from './test-supabase-config';
import { isAllowedPrecacheUrl } from '../scripts/pwa-build.mjs';
import { waitForHydratedPage } from './auth-helpers';
import { controlledByBuiltWorker } from './service-worker-helpers';
import en from '../src/locales/en/translation.json' with { type: 'json' };

// Real built service worker, real CacheStorage. Every test uses its own browser context so worker
// registrations and caches never leak between cases. The worker does not claim clients, so each case
// reloads once to be controlled by it (the same thing a second launch does for a real user).
//
// Worker churn (PAF-175): every fresh context pays a full worker install (precache of the public
// build). Only cases that assert install/cache/offline behaviour take that cost; the manifest case
// blocks workers so it adds none, and readiness is the explicit activated + controlled signal from
// service-worker-helpers.ts rather than an unverified `serviceWorkers()[0]`. Isolation is kept: each
// real-worker case still owns its context, caches and registration, and closes it exactly once.
const BASE_URL = 'http://127.0.0.1:4173';
const password = 'Password123!';
const config = localConfig();

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
// Account signup + sign-in + worker install in one test needs more than the 30s default.
test.setTimeout(90_000);

type CacheEntry = { cache: string; path: string; contentType: string };

test('installs the worker without prompting or showing an update, and precaches only public assets', async ({
  browser
}) => {
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const counter = { calls: 0 };
      Object.defineProperty(window, '__permissionRequests', { value: counter });
      if ('Notification' in window)
        Notification.requestPermission = () => {
          counter.calls += 1;
          return Promise.resolve('denied');
        };
    });
    await page.goto('/login');
    await waitForHydratedPage(page);
    await controlledByBuiltWorker(page);

    const entries = await cacheEntries(page);
    expectPublicCacheOnly(entries);
    expect(entries.some((entry) => entry.path === '/offline.html')).toBe(true);
    expect(entries.some((entry) => entry.path === '/manifest.webmanifest')).toBe(true);
    expect(entries.some((entry) => entry.path.startsWith('/icons/'))).toBe(true);

    expect(await page.evaluate(() => Reflect.get(window, '__permissionRequests').calls)).toBe(0);
    // The persistent live region is mounted exactly once and stays empty: no update is offered.
    const region = page.getByTestId('pwa-update-region');
    await expect(region).toHaveCount(1);
    await expect(region).toHaveAttribute('aria-live', 'polite');
    expect((await region.textContent())?.trim()).toBe('');
    await expect(page.getByRole('alert')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('never stores authenticated navigations, SSR HTML, server functions or Supabase auth traffic', async ({
  browser
}) => {
  const actor = await createActor();
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    const page = await context.newPage();
    const authRequests: string[] = [];
    context.on('request', (request) => {
      if (request.url().includes('/auth/v1')) authRequests.push(request.url());
    });
    await signIn(page, actor);
    await controlledByBuiltWorker(page);
    await page.goto('/notifications/preferences');
    await waitForHydratedPage(page);
    await expect(
      page.getByRole('heading', { name: en.notificationPreferences.title })
    ).toBeVisible();
    await page.goto('/dashboard');
    await waitForHydratedPage(page);
    expect(authRequests.length).toBeGreaterThan(0);

    const entries = await cacheEntries(page);
    expectPublicCacheOnly(entries);
    for (const entry of entries) {
      expect(entry.path).not.toContain('/auth/v1');
      expect(entry.path).not.toContain('_serverFn');
      expect(entry.path).not.toMatch(/^\/(dashboard|notifications|matches|community)/);
    }
    const htmlEntries = entries.filter((entry) => entry.contentType.includes('text/html'));
    expect(htmlEntries.map((entry) => entry.path)).toEqual(['/offline.html']);

    // No cached text body may carry the signed-in account's private data.
    const leaked = await page.evaluate(
      async ({ email, name }) => {
        const found: string[] = [];
        for (const cacheName of await caches.keys()) {
          const cache = await caches.open(cacheName);
          for (const request of await cache.keys()) {
            const response = await cache.match(request);
            const type = response?.headers.get('content-type') ?? '';
            if (!response || !/text|json|javascript|css/.test(type)) continue;
            const body = await response.text();
            if (body.includes(email) || body.includes(name)) found.push(request.url);
          }
        }
        return found;
      },
      { email: actor.email, name: actor.name }
    );
    expect(leaked).toEqual([]);
  } finally {
    await context.close();
  }
});

test('offline launches of a private URL show only the public document and recover on reconnect', async ({
  browser
}) => {
  const actor = await createActor();
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    const page = await context.newPage();
    await signIn(page, actor);
    await controlledByBuiltWorker(page);
    const before = await cacheEntries(page);

    await context.setOffline(true);
    for (const path of ['/matches/my', '/dashboard']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: en.pwa.offline.title })).toBeVisible();
      await expect(page.getByText(en.pwa.offline.body)).toBeVisible();
      await expect(page.getByRole('button', { name: en.pwa.offline.retry })).toBeVisible();
      const text = await page.locator('body').innerText();
      expect(text).not.toContain(actor.name);
      expect(text).not.toContain(actor.email);
      await expect(page.locator('html')).not.toHaveAttribute('data-app-hydrated', 'true');
    }
    expect(await cacheEntries(page)).toEqual(before);

    // Retrying while still offline stays honest: the same public document, never a fake app.
    const offlineUrl = page.url();
    await page.getByRole('button', { name: en.pwa.offline.retry }).click();
    await expect(page.getByRole('heading', { name: en.pwa.offline.title })).toBeVisible();
    expect(page.url()).toBe(offlineUrl);

    // Chromium's synthetic online event can precede network restoration, so the automatic reload
    // may land on the public document again. Explicit Retry is the user-visible recovery contract.
    await context.setOffline(false);
    await expect(async () => {
      const retry = page.getByRole('button', { name: en.pwa.offline.retry });
      if (await retry.count()) await retry.click();
      await expect(page.locator('html')).toHaveAttribute('data-app-hydrated', 'true', {
        timeout: 3_000
      });
    }).toPass({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: en.pwa.offline.title })).toHaveCount(0);
    await expect(page).toHaveURL(offlineUrl);
  } finally {
    await context.close();
  }
});

test('account A then B in one browser: private responses stay uncacheable and no prior identity survives offline or back navigation', async ({
  browser
}) => {
  const [accountA, accountB] = [await createActor(), await createActor()];
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    const page = await context.newPage();
    await signIn(page, accountA);
    await controlledByBuiltWorker(page);
    const privateDocument = await page.goto('/dashboard');
    await waitForHydratedPage(page);
    expect(privateDocument?.headers()['cache-control']).toContain('no-store');
    expect(privateDocument?.headers()['cache-control']).toContain('private');

    // The PWA start_url is now the public homepage: online launch shows the dashboard CTA for A,
    // as a private, uncacheable response that never carries A's identity.
    const homeA = await page.goto('/');
    await waitForHydratedPage(page);
    expect(homeA?.status()).toBe(200);
    expect(homeA?.headers()['cache-control']).toBe('private, no-store');
    await expect(
      page.getByRole('link', { name: en.publicHomepage.actions.dashboard })
    ).toBeVisible();
    await expect(page.getByRole('link', { name: en.publicHomepage.actions.signIn })).toHaveCount(0);
    expect(await cacheEntries(page)).not.toContainEqual(expect.objectContaining({ path: '/' }));
    const homeTextA = await page.locator('body').innerText();
    for (const value of [accountA.name, accountA.email]) expect(homeTextA).not.toContain(value);

    // Sign-out ends A's session; B signs in on the same browser storage and worker.
    await context.clearCookies();
    await clearBrowserStorage(page);
    await signIn(page, accountB);
    await page.goto('/dashboard');
    await waitForHydratedPage(page);
    await page.goto('/');
    await waitForHydratedPage(page);
    await expect(
      page.getByRole('link', { name: en.publicHomepage.actions.dashboard })
    ).toBeVisible();
    const homeTextB = await page.locator('body').innerText();
    for (const value of [accountA.name, accountA.email, accountB.name, accountB.email])
      expect(homeTextB).not.toContain(value);

    const entries = await cacheEntries(page);
    expectPublicCacheOnly(entries);
    expect(entries.map((entry) => entry.path)).not.toContain('/');
    const leaked = await page.evaluate(
      async ({ names }) => {
        const found: string[] = [];
        for (const cacheName of await caches.keys()) {
          const cache = await caches.open(cacheName);
          for (const request of await cache.keys()) {
            const response = await cache.match(request);
            const type = response?.headers.get('content-type') ?? '';
            if (!response || !/text|json|javascript|css/.test(type)) continue;
            const body = await response.text();
            if (names.some((value) => body.includes(value))) found.push(request.url);
          }
        }
        return found;
      },
      { names: [accountA.email, accountA.name, accountB.email, accountB.name] }
    );
    expect(leaked).toEqual([]);

    await context.setOffline(true);
    await page.goto('/matches/my');
    await expect(page.getByRole('heading', { name: en.pwa.offline.title })).toBeVisible();
    // Root offline: the public offline document, never a stale homepage.
    await page.goto('/');
    await expect(page.getByRole('heading', { name: en.pwa.offline.title })).toBeVisible();
    await expect(page.getByRole('heading', { name: en.publicHomepage.hero.title })).toHaveCount(0);
    await expect(page.getByRole('link', { name: en.publicHomepage.actions.dashboard })).toHaveCount(
      0
    );
    await page.goBack();
    const text = await page.locator('body').innerText();
    for (const value of [accountA.name, accountA.email, accountB.name, accountB.email])
      expect(text).not.toContain(value);
  } finally {
    await context.close();
  }
});

// Dropping A's cookies under a live page and worker lets the app's auth teardown navigate the
// document (e.g. to /login) at an unpredictable moment, which destroys the JS execution context
// while the storage-clear evaluate is dispatching. Settling the load state first and retrying only
// on that specific error guarantees the clear lands on a stable document; any other error, or a
// context that keeps dying, fails loudly.
async function clearBrowserStorage(page: Page): Promise<void> {
  const attempts = 3;
  for (let attempt = 1; ; attempt += 1) {
    await page.waitForLoadState('load');
    try {
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
      return;
    } catch (error) {
      const destroyed =
        error instanceof Error && /execution context was destroyed/i.test(error.message);
      if (!destroyed || attempt >= attempts) throw error;
    }
  }
}

async function cacheEntries(page: Page): Promise<CacheEntry[]> {
  const entries = await page.evaluate(async () => {
    const found: CacheEntry[] = [];
    for (const cache of await caches.keys()) {
      const opened = await caches.open(cache);
      for (const request of await opened.keys()) {
        const response = await opened.match(request);
        found.push({
          cache,
          path: new URL(request.url).pathname,
          contentType: response?.headers.get('content-type') ?? ''
        });
      }
    }
    return found;
  });
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

function expectPublicCacheOnly(entries: CacheEntry[]): void {
  expect(entries.length).toBeGreaterThan(0);
  for (const entry of entries) {
    expect(entry.cache).toMatch(/^workbox-precache/);
    expect(isAllowedPrecacheUrl(entry.path.slice(1)), entry.path).toBe(true);
  }
}

async function createActor(): Promise<{ email: string; name: string }> {
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const email = `pwa-${crypto.randomUUID()}@test.local`;
  const signup = await client.auth.signUp({ email, password });
  if (signup.error || !signup.data.session)
    throw new Error(`Could not create local E2E actor: ${signup.error?.message ?? 'no session'}`);
  const session = await client.auth.setSession(signup.data.session);
  if (session.error) throw session.error;
  const name = `Pwa ${crypto.randomUUID().slice(0, 8)}`;
  const onboarded = await client.rpc('onboard_player', {
    p_display_name: name,
    p_preferred_side: 'EITHER',
    p_initial_level: 3.2
  });
  if (onboarded.error) throw onboarded.error;
  return { email, name };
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
