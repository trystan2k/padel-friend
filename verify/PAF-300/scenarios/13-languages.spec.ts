import type { Page } from '@playwright/test';
import { test } from '../../../e2e/verify-fixture';
import {
  account,
  button,
  copy,
  expect,
  main,
  matchPath,
  overflow,
  RAW_KEY,
  sheet,
  visit,
  type Locale
} from '../helpers';

// Chromium enlarges text through `text-size-adjust` only when it emulates a phone.
test.describe.configure({ timeout: 240_000 });

test.use({ isMobile: true, hasTouch: true });

const ENLARGE =
  'html, body, * { -webkit-text-size-adjust: 200% !important; text-size-adjust: 200% !important; }';

async function sound(page: Page, where: string) {
  await expect(main(page)).not.toContainText(RAW_KEY);
  await expect(main(page)).not.toContainText(/\{\{|\bnull\b|undefined/);
  expect(await overflow(page), `${where}: sideways overflow`).toBeLessThanOrEqual(0);
  const clipped = await page.locator('button, a[href]').evaluateAll((elements) =>
    elements
      .filter((element) => element.getClientRects().length > 0)
      .filter(
        (element) =>
          getComputedStyle(element).overflow !== 'visible' &&
          element.scrollWidth > element.clientWidth + 1
      )
      .map((element) => element.textContent)
  );
  expect.soft(clipped, `${where}: clipped actions`).toEqual([]);
}

/** Checks a screen at 390 and 320 px, keeping a 320 px screenshot through `shot`. */
async function check(page: Page, shot: (p: Page, n: string) => Promise<void>, name: string) {
  await sound(page, `${name} at 390`);
  await shot(page, name);
  await page.setViewportSize({ width: 320, height: 844 });
  await sound(page, `${name} at 320`);
  await page.setViewportSize({ width: 390, height: 844 });
}

async function enlarge(page: Page) {
  const heading = page.getByRole('heading', { level: 1, includeHidden: true });
  const height = () =>
    heading.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects()[0]!.height;
    });
  const before = await height();
  await page.addStyleTag({ content: ENLARGE });
  await expect.poll(height, { message: 'text did not double' }).toBeGreaterThan(before * 1.8);
}

/** Tabs through the page; returns the focused controls that the sticky bar covers. */
async function coveredByBar(page: Page) {
  const covered = new Set<string>();
  for (let step = 0; step < 30; step += 1) {
    await page.keyboard.press('Tab');
    const fault = await page.evaluate(() => {
      const element = document.activeElement;
      const bar = document.querySelector('[data-match-action-bar], [data-result-section="actions"]');
      if (!element || element === document.body || !bar || bar.contains(element)) return '';
      if (!element.closest('main')) return '';
      const under = element.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
      const name = element.getAttribute('aria-label') ?? element.textContent;
      return under > 1 ? `${name}: ${Math.round(under)}px under` : '';
    });
    if (fault) covered.add(fault);
  }
  return [...covered];
}

for (const [locale, name, code] of [
  ['es', 's13-es', 'ES'],
  ['pt-BR', 's13-pt', 'PT']
] as const satisfies readonly (readonly [Locale, string, string])[]) {
  test(`13: ${locale}, large text and keyboard`, async ({ actor, shot }) => {
    const t = copy(locale).matches;
    const page = await actor(account(name), { locale });
    const record = await matchPath(page, `Almudena ${code} Record`);
    const pending = await matchPath(page, `Laranjeiras ${code} Pending`);
    const correction = await matchPath(page, `Centre ${code} Correction`);
    const groups = await matchPath(page, 'Valdebebas Norte Groups');

    await visit(page, `${record}/record`);
    await button(page, t.results.entry.continue).click();
    const fields = page.getByRole('group').getByRole('textbox');
    // By keyboard only: arrows step a set score.
    await fields.nth(0).focus();
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Tab');
    await fields.nth(1).focus();
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowUp');
    await button(page, t.results.entry.reviewResult).focus();
    await page.keyboard.press('Enter');
    const error = page.getByText(t.results.entry.scoreRange, { exact: true }).first();
    await expect(error).toBeVisible();
    await expect(fields.nth(0)).toBeFocused();
    const errorId = await error.locator('xpath=ancestor::p[1]').getAttribute('id');
    expect((await fields.nth(0).getAttribute('aria-describedby'))!.split(' ')).toContain(errorId);
    await check(page, shot, `record-error-${code}`);
    await fields.nth(1).focus();
    await page.keyboard.press('ArrowDown');
    await fields.nth(2).focus();
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowUp');
    await fields.nth(3).focus();
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowUp');
    await button(page, t.results.entry.reviewResult).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.results.entry.reviewHeading);
    await check(page, shot, `review-${code}`);

    await visit(page, pending);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.results.check.heading);
    await check(page, shot, `check-${code}`);
    await enlarge(page);
    expect(await overflow(page), 'check at 200%').toBeLessThanOrEqual(0);
    expect.soft(await coveredByBar(page), 'check at 200%: covered').toEqual([]);
    await shot(page, `check-200-${code}`);
    await visit(page, pending);
    await button(page, t.results.check.wrong).click();
    await expect(sheet(page)).toBeVisible();
    await check(page, shot, `sheet-${code}`);
    await enlarge(page);
    const sendButton = sheet(page).getByRole('button', { name: t.results.dispute.send });
    await expect(sendButton).toBeInViewport({ ratio: 0.99 });
    await expect(
      sheet(page).getByRole('button', { name: t.results.reject.cancel })
    ).toBeInViewport({ ratio: 0.99 });
    await shot(page, `sheet-200-${code}`);
    await sheet(page).getByRole('radio').first().click();
    await sendButton.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.results.dispute.sentHeading);
    await check(page, shot, `dispute-sent-${code}`);

    await visit(page, correction);
    await page.getByRole('link', { name: t.corrections.page.checkLink }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.corrections.page.checkHeading);
    await check(page, shot, `correction-${code}`);
    await enlarge(page);
    expect(await overflow(page), 'correction at 200%').toBeLessThanOrEqual(0);
    expect.soft(await coveredByBar(page), 'correction at 200%: covered').toEqual([]);

    await visit(page, correction);
    await page
      .getByRole('link', { name: copy(locale).statistics.detail.report.title })
      .click();
    await expect(page).toHaveURL(/\/groups\//);
    await check(page, shot, `report-${code}`);
    await visit(page, groups);
    await check(page, shot, `groups-${code}`);
  });
}
