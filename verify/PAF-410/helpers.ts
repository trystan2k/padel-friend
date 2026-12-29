import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { waitForHydratedPage } from '../../e2e/auth-helpers';

export const account = (name: string) => `verify.${name}@example.com`;

export type Locale = 'en' | 'es' | 'pt-BR';

export const copy = (locale: Locale) =>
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

export async function chooseCommunity(page: Page, name: string) {
  await page.getByRole('combobox', { name: 'Switch community' }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

/** Opens a match from the card of a list, and waits for the detail page. */
export async function openMatch(page: Page, venue: string) {
  await card(page, venue).getByRole('link', { name: venue, exact: true }).click();
  await page.waitForURL(/\/matches\/[0-9a-f-]{36}$/);
  await waitForHydratedPage(page);
}

/** The inbox rows about one venue with this title. */
export const notice = (page: Page, title: string, venue: string) =>
  page
    .locator('[data-notification-id]')
    .filter({ hasText: title })
    .filter({ hasText: venue });

export const RAW_KEY = /\b(matches|matchRegistration|notifications|home|push)\.[a-zA-Z_]+/;

export const overflowAt = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
