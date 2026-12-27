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
      // Native checkboxes/radios include their explicitly associated clickable label, and a switch
      // drawn inside a label (SwitchRow) is toggled by the whole row.
      const label =
        element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)
          ? element.labels?.[0]
          : element.getAttribute('role') === 'switch'
            ? element.closest('label')
            : null;
      // A link stretched by an absolute `::after` (NotificationRow) is tapped on its containing row.
      const after = getComputedStyle(element, '::after');
      const stretched =
        element instanceof HTMLElement &&
        after.position === 'absolute' &&
        after.top === '0px' &&
        after.bottom === '0px'
          ? element.offsetParent
          : null;
      const box = (label ?? stretched ?? element).getBoundingClientRect();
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
        '/notifications/push',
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
            const date = page.locator('#home-top time').first();
            await expect(date).toBeVisible();
            await expect(date).toHaveAttribute('datetime', /T/);
            await expect(page.locator('#home-greeting')).toBeVisible();
            const level = page.getByRole('region', { name: copy.home.levelTitle });
            await expect(level.locator('strong')).toHaveText(/\d/);
            await expect(level).toContainText(copy.profile.reliability);
          }
        });
      }
      await page.context().close();
    }
  });
});
