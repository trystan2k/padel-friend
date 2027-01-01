import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { waitForHydratedPage } from '../../e2e/auth-helpers';
import { expect as fixtureExpect } from '../../e2e/verify-fixture';

/** The preview has needed over 10 s to answer one write: same assertions, a longer wait. */
export const expect = fixtureExpect.configure({ timeout: 45_000 });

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

export const MATCH_PATH = /\/matches\/[0-9a-f-]{36}$/;

/** The address of a match, found by its venue in the player's own lists. */
export async function matchPath(page: Page, venue: string) {
  for (const list of ['/matches/my', '/matches', '/matches/past']) {
    await visit(page, list);
    // A card links the venue name; a past match row holds it in its text.
    const links = page.locator('main a[href]').filter({ hasText: venue });
    for (const link of await links.all()) {
      const href = await link.getAttribute('href');
      if (href && MATCH_PATH.test(href)) return href;
    }
  }
  throw new Error('No link to the match at ' + venue);
}

export const h1 = (page: Page) => page.getByRole('heading', { level: 1 });

export const main = (page: Page) => page.getByRole('main');

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

export const link = (page: Page, name: string | RegExp) =>
  page.getByRole('link', { name, exact: typeof name === 'string' });

/** Visible text only: closed disclosures keep their content in the page. */
export const text = (page: Page, value: string | RegExp) =>
  page.getByText(value, { exact: typeof value === 'string' }).filter({ visible: true });

/** A request card, by its heading: the player while open, what happened once answered. */
export const card = (page: Page, heading: string | RegExp) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('heading', { level: 3, name: heading, exact: typeof heading === 'string' })
  });

export const cardHeading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 3, name, exact: true });

export const sheet = (page: Page) => page.getByRole('dialog');

export const actionBar = (page: Page) => page.locator('[data-match-action-bar]');

export const RAW_KEY = /\b(matches|matchRegistration|notifications|pwa)\.[a-zA-Z_]+/;

export const overflow = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
