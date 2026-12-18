import { expect, test, type Page } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { copies, resultFixtures } from './matches-results-fixtures';

const target = 44;

/** Real computed geometry, never source-string or screenshot-only target proof. */
async function auditControls(page: Page) {
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
  const controls = page.locator(
    'a[href], button, input:not([type=hidden]):not([aria-hidden=true][tabindex="-1"]), select, textarea, [role=combobox], [role=switch], summary'
  );
  for (const control of await controls.all()) {
    if (!(await control.isVisible())) continue;
    await expect(control).toHaveAccessibleName(/\S/);
    const geometry = await control.evaluate((element) => {
      // Native checkboxes/radios include their explicitly associated clickable label.
      const label =
        element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)
          ? element.labels?.[0]
          : null;
      const box = (label ?? element).getBoundingClientRect();
      return { width: box.width, height: box.height, html: element.outerHTML.slice(0, 180) };
    });
    expect(geometry.width, geometry.html).toBeGreaterThanOrEqual(target);
    expect(geometry.height, geometry.html).toBeGreaterThanOrEqual(target);
  }
}

async function bypass(page: Page, name: string) {
  const skip = page.getByRole('link', { name });
  await skip.focus();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
}

test.describe('authorized primary-flow accessibility', () => {
  test.describe.configure({ mode: 'serial' });
  let f: Awaited<ReturnType<typeof resultFixtures>>;
  let upcoming: string;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    f = await resultFixtures(browser, { memberCount: 8 });
    await f.completedEvent();
    upcoming = await f.event(9);
  });
  test.afterAll(async () => {
    test.setTimeout(120_000);
    await f?.cleanup();
  });

  test('Home, discovery, registration/Reserve, creation, rating, preferences and authorized diagnostics', async () => {
    test.setTimeout(240_000);
    for (const locale of ['en', 'pt-BR', 'es'] as const) {
      const page = await f.page(f.creator, locale, 320, locale === 'es' ? 'dark' : 'light');
      for (const path of [
        '/dashboard',
        '/me',
        '/onboarding/community',
        '/matches/create',
        `/matches/${upcoming}`,
        `/players/${f.creator.id}`,
        '/notifications',
        '/notifications/preferences',
        `/community/${f.community}/repairs`
      ]) {
        await test.step(`${locale} ${path}`, async () => {
          await page.goto(path);
          await waitForHydratedPage(page);
          await bypass(page, copies[locale].accessibility.skipToContent);
          for (const width of [1280, 640, 320]) {
            await page.setViewportSize({ width, height: 900 });
            await auditControls(page);
          }
          if (path === '/dashboard') {
            const copy = copies[locale];
            const date = page.locator('#home-top > div:nth-child(2) time');
            await expect(date).toBeVisible();
            const asOf = await date.getAttribute('datetime');
            expect(asOf).not.toBeNull();
            // F27: the Home date is the labeled UTC calendar day, never passed off as local.
            await expect(date).toHaveText(
              `${new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }).format(
                new Date(asOf!)
              )} · UTC`
            );
            const hero = page.locator('#home-top > section').first();
            await expect(page.locator('#home-greeting')).toBeVisible();
            await expect(hero).toContainText(copy.home.levelTitle);
            await expect(hero.locator('strong')).toHaveText(/\d/);
            await expect(hero).toContainText(copy.profile.reliability);
            expect(await date.evaluate((element) => Boolean(element.closest('main')))).toBe(true);
            expect(
              await hero.evaluate((element) =>
                Boolean(
                  element.compareDocumentPosition(
                    document.querySelector('#home-top > div:nth-child(2) time')!
                  ) & Node.DOCUMENT_POSITION_PRECEDING
                )
              )
            ).toBe(true);
          }
        });
      }
      await page.context().close();
    }
  });
});
