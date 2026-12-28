import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { waitForHydratedPage } from '../../e2e/auth-helpers';
import { expect } from '../../e2e/verify-fixture';

export const account = (name: string) => `verify.${name}@example.com`;

export const copy = (locale: 'en' | 'es' | 'pt-BR') =>
  JSON.parse(
    readFileSync(new URL(`../../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
  );

export async function visit(page: Page, path: string) {
  await page.goto(path);
  await waitForHydratedPage(page);
}

export const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** The match card of one venue, also inside a narrower scope. */
export const card = (scope: Page | Locator, venue: string) =>
  scope.getByRole('article', { name: venue, exact: true });

export const pills = (matchCard: Locator) => matchCard.getByRole('list').getByRole('listitem');

/** Venue names of the match cards, in reading order. */
export const venues = (scope: Page | Locator) => scope.getByRole('article').getByRole('heading');

export async function chooseCommunity(page: Page, name: string, label = 'Switch community') {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

/** A set score as the page prints it, with its word joiners. */
export const score = (sets: string) =>
  new RegExp(sets.replace(/-/g, '\u2060?–\u2060?').replace(/ /g, '\\s'));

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
