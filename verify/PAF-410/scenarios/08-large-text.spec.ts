import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, copy, pills, visit, type Locale } from '../helpers';

// Chromium enlarges text through `text-size-adjust` only when it emulates a phone.
test.use({ isMobile: true, hasTouch: true });

const WIDTHS = [320, 360, 390];
const TABS = ['/matches', '/matches/my', '/matches/past'] as const;
const ENLARGE =
  'html, body, * { -webkit-text-size-adjust: 200% !important; text-size-adjust: 200% !important; }';

/** Loads a page and doubles its text, proving that the text really doubled. */
async function visitLarge(page: Page, path: string) {
  await visit(page, path);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  const height = () =>
    heading.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects()[0]!.height;
    });
  const before = await height();
  await page.addStyleTag({ content: ENLARGE });
  await expect.poll(height, { message: `${path}: text did not double` }).toBeGreaterThan(
    before * 1.8
  );
}

/** What overlaps or leaves its box in the tab bar and the three page views. */
const navigationFaults = (page: Page) =>
  page.evaluate(() => {
    const faults: string[] = [];
    const textOf = (element: Element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect();
    };
    const check = (items: Element[], where: string) => {
      const boxes = items.map((item) => item.getBoundingClientRect());
      items.forEach((item, index) => {
        const box = boxes[index]!;
        const text = textOf(item);
        const name = `${where} "${item.textContent}"`;
        if (text.width > 0 && (text.left < box.left - 1 || text.right > box.right + 1))
          faults.push(`${name}: label wider than its tab`);
        // Both directions: a row may wrap.
        const covers = boxes
          .slice(0, index)
          .some(
            (other) =>
              box.left < other.right - 1 &&
              other.left < box.right - 1 &&
              box.top < other.bottom - 1 &&
              other.top < box.bottom - 1
          );
        if (covers) faults.push(`${name}: overlaps another tab`);
      });
    };
    check([...document.querySelectorAll('[data-app-nav] li')], 'tab bar');
    check([...document.querySelectorAll('main nav a')], 'page view');
    return faults;
  });

async function expectBadge(page: Page, unread: string, width: number) {
  const name = new RegExp(`^${unread.replace('{{count}}', '\\d+')}$`);
  const badge = page
    .getByRole('main')
    .getByRole('link', { name })
    .locator('span')
    .filter({ hasText: /^\d+\+?$/ });
  await expect(badge).toBeVisible();
  const measured = await badge.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    return {
      left: box.left,
      right: box.right,
      top: box.top,
      // How far the text leaves the badge sideways, or is cut off.
      spillLeft: Math.max(0, Math.round(box.left - text.left)),
      spillRight: Math.max(0, Math.round(text.right - box.right)),
      // At `line-height: 1` the font's own box is taller than the line, so scroll height alone
      // does not mean a cut: the badge must hide nothing and be as tall as the font.
      hides: getComputedStyle(element).overflow !== 'visible',
      shortBy: Math.max(0, Number.parseFloat(getComputedStyle(element).fontSize) - box.height),
      size: [Math.round(box.width), Math.round(box.height), Math.round(text.height)]
    };
  });
  const faults = `badge at ${width}px (badge w, badge h, text h: ${measured.size})`;
  expect(measured.spillLeft, faults).toBeLessThanOrEqual(1);
  expect(measured.spillRight, faults).toBeLessThanOrEqual(1);
  expect(measured.hides, faults).toBe(false);
  expect(measured.shortBy, faults).toBeLessThanOrEqual(1);
  expect(measured.left, `badge at ${width}px`).toBeGreaterThanOrEqual(0);
  expect(measured.right, `badge at ${width}px`).toBeLessThanOrEqual(width);
  expect(measured.top, `badge at ${width}px`).toBeGreaterThanOrEqual(0);
}

for (const [locale, name] of [
  ['es', 's08-es'],
  ['pt-BR', 's08-pt'],
  ['en', 's08-en']
] as const satisfies readonly (readonly [Locale, string])[]) {
  test(`08: large text in ${locale}`, async ({ actor, shot }) => {
    const t = copy(locale);
    const player = await actor(account(name), { locale });

    // The data holds one card per state.
    await visit(player, '/matches/my');
    const first = (venue: string) => pills(card(player, venue)).first();
    await expect(first('Polideportivo Universitario de la Almudena')).toHaveText(
      t.matches.pills.youreIn
    );
    await expect(first('Complexo Desportivo Municipal das Laranjeiras')).toHaveText(
      t.matches.pills.groupFilling
    );
    await expect(first('Riverside Indoor Sports and Leisure Centre')).toHaveText(
      new RegExp(t.matches.pills.reservePlace.replace('{{position}}', '\\d'))
    );
    await expect(first('Centro Recreativo Santa Engracia')).toHaveText(
      t.matches.management.cancelled
    );
    await expect(first('Pavilhao Desportivo Nossa Senhora')).toHaveText(t.matches.pills.reconfirm);
    await expect(first('Ciudad Deportiva Valdebebas Norte')).toHaveText(
      t.matches.pills.invitedBy.replace('{{name}}', 'Maximiliano Alburquerque')
    );

    for (const width of WIDTHS) {
      await player.setViewportSize({ width, height: 844 });
      for (const path of TABS) {
        await visitLarge(player, path);
        const where = `${path} at ${width}px`;
        expect(
          await player.evaluate(() => document.documentElement.scrollWidth),
          `${where}: sideways overflow`
        ).toBeLessThanOrEqual(width);
        expect(await navigationFaults(player), where).toEqual([]);
        await expectBadge(player, t.notifications.badge_other, width);
        // The current tab of the bar is on the screen, and so is every other destination.
        await expect(player.locator('[data-app-nav] [aria-current="page"]')).toBeInViewport({
          ratio: 0.9
        });
        const destinations = player.locator('[data-app-nav] a');
        await expect(destinations).toHaveCount(5);
        for (const destination of await destinations.all())
          await expect(destination, where).toBeInViewport({ ratio: 0.99 });
        if (width === 390)
          await shot(player, `large-${path.split('/')[2] ?? 'available'}-${locale}`);
      }
    }
  });
}
