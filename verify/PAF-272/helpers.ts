import { waitForHydratedPage } from '../../e2e/auth-helpers';
import { expect } from '../../e2e/verify-fixture';
import type { Locator, Page } from '@playwright/test';

export const account = (name: string) => `verify.${name}@example.com`;

export async function home(page: Page) {
  await page.goto('/dashboard');
  await waitForHydratedPage(page);
}

export async function visit(page: Page, path: string) {
  await page.goto(path);
  await waitForHydratedPage(page);
}

export const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** The next match card's "Open match" link, to the match detail page. */
export async function openNextMatch(page: Page) {
  await region(page, 'Next match').getByRole('link', { name: 'Open match' }).click();
  await expect(page).toHaveURL(/\/matches\/[0-9a-f-]{36}$/);
  await waitForHydratedPage(page);
  return new URL(page.url()).pathname;
}

/** No court: the group is shown as four players in a row. */
export async function expectAvatars(page: Page, names: string[]) {
  const card = region(page, 'Next match');
  const players = card.getByRole('list', { name: 'Players in your group' }).getByRole('listitem');
  await expect(players).toHaveCount(4);
  for (const [index, name] of names.entries()) await expect(players.nth(index)).toContainText(name);
  await expect(card.getByRole('list', { name: 'Your side' })).toHaveCount(0);
  await expect(card.getByRole('list', { name: 'Other side' })).toHaveCount(0);
}

export async function expectCourt(page: Page, yours: string[], others: string[]) {
  const card = region(page, 'Next match');
  for (const [side, names] of [
    ['Your side', yours],
    ['Other side', others]
  ] as const) {
    const places = card.getByRole('list', { name: side }).getByRole('listitem');
    await expect(places).toHaveCount(2);
    for (const [index, name] of names.entries()) await expect(places.nth(index)).toContainText(name);
  }
  await expect(card.getByRole('list', { name: 'Players in your group' })).toHaveCount(0);
}

/** Inside the viewport without scrolling, and not covered by the tab bar. */
export async function expectOnFirstScreen(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 });
  const uncovered = await target.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return [box.top + 2, box.bottom - 2].every((y) =>
      node.contains(document.elementFromPoint(box.left + box.width / 2, y))
    );
  });
  expect(uncovered, 'main action is covered').toBe(true);
}

export const pairButtons = (page: Page) => page.getByRole('button', { name: /pairs/i });
