import { expect, test, type BrowserContext } from '@playwright/test';
import { fixtures, en, sql } from './matches-management-fixtures';
import { waitForHydratedPage } from './auth-helpers';
import { builtWorker, installBuiltWorker } from './service-worker-helpers';

// Synthetic events enter the REAL built worker. Only the OS notification display boundary is
// replaced; window focus/navigation and recipient-private server resolution remain real.
//
// Worker churn (PAF-175): each case owns one context with exactly one real worker install (fixture
// contexts block workers). Readiness is the activated + controlled signal from
// service-worker-helpers.ts and the Worker handle is the verified built `/sw.js` (event subscribed
// before navigation), never an unchecked `serviceWorkers()[0]`. Patched worker state is restored in
// `finally` so no override outlives the tap that needed it.
test.setTimeout(120_000);
async function tap(context: BrowserContext, data: unknown) {
  const installed = builtWorker(context);
  if (!installed) throw new Error('Built service worker missing');
  await installed.evaluate(async (value) => {
    // Synthetic clicks lack Chromium user activation: replace focus only, not navigation/auth.
    const clients: unknown = Reflect.get(self, 'clients');
    if (typeof clients !== 'object' || clients === null) throw new Error('Missing clients');
    const matchAll: unknown = Reflect.get(clients, 'matchAll');
    if (typeof matchAll !== 'function') throw new Error('Missing matchAll');
    const windows: unknown = await Reflect.apply(matchAll, clients, [
      { type: 'window', includeUncontrolled: true }
    ]);
    if (!Array.isArray(windows)) throw new Error('Missing app windows');
    const patched = windows.map((client) => {
      const prototype = Object.getPrototypeOf(client);
      const original = Object.getOwnPropertyDescriptor(prototype, 'focus');
      Object.defineProperty(prototype, 'focus', {
        configurable: true,
        value: async function () {
          return this;
        }
      });
      return { prototype, original };
    });
    try {
      const pending: Promise<unknown>[] = [];
      const event = new Event('notificationclick');
      Object.defineProperties(event, {
        notification: { value: { data: value, close() {} } },
        waitUntil: { value: (task: Promise<unknown>) => pending.push(task) }
      });
      self.dispatchEvent(event);
      await Promise.all(pending);
    } finally {
      for (const { prototype, original } of patched)
        if (original) Object.defineProperty(prototype, 'focus', original);
    }
  }, data);
}

test('signed-out tap preserves safe detail through login; foreign account receives no private target', async ({
  browser
}) => {
  const f = await fixtures(browser, { memberCount: 1 });
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    const eventId = await f.event(1);
    const [notice] = await f.notifications(f.members[0]!, 'match_event_published', eventId);
    expect(notice).toBeDefined();
    const page = await context.newPage();
    await installBuiltWorker(context, page, '/login');
    await tap(context, { notificationId: notice!.id });
    await expect(page).toHaveURL(/\/login\?next=/);
    await waitForHydratedPage(page);
    await page.getByLabel(en.auth.loginEmailLabel).fill(f.members[0]!.email);
    await page.getByLabel(en.auth.loginPasswordLabel, { exact: true }).fill('Password123!');
    await page.getByRole('button', { name: en.auth.loginSubmit }).click();
    await expect(page).toHaveURL('/notifications/' + notice!.id);
    await waitForHydratedPage(page);
    await expect(
      page.getByRole('link', { name: en.notifications.match.openEvent })
    ).toHaveAttribute('href', '/matches/' + eventId);
    const foreign = await f.page(f.guest);
    await foreign.goto('/notifications/' + notice!.id);
    await waitForHydratedPage(foreign);
    await expect(foreign.getByRole('alert')).toContainText(en.notifications.error);
    await expect(foreign.getByRole('link', { name: en.notifications.match.openEvent })).toHaveCount(
      0
    );
    const [stored] = await sql(
      `select read_at from public.notifications where id='` + notice!.id + `'`
    );
    expect(stored).toBeDefined();
  } finally {
    await context.close();
    await f.cleanup();
  }
});
