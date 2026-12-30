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

export const region = (page: Page, name: string | RegExp) =>
  page.getByRole('region', { name, exact: typeof name === 'string' });

export const actionBar = (page: Page) => page.locator('[data-match-action-bar]');

/** A join result is read out to screen readers and not drawn: the page already shows it. */
export async function expectOnlyAnnounced(page: Page, message: string) {
  const line = page.getByText(message, { exact: true });
  await expect(line).toHaveCount(1);
  await expect(page.getByRole('status').filter({ hasText: message })).toHaveCount(1);
  const box = await line.boundingBox();
  expect(Math.max(box?.width ?? 0, box?.height ?? 0), message).toBeLessThanOrEqual(1);
}

/** The dark card at the top of the match: the one with the page's `h1`. */
export const hero = (page: Page) => page.locator('h1').locator('xpath=ancestor::div[2]');

/** The venue's card below the facts. */
export const venueHeading = (page: Page, venue: string) =>
  page.getByRole('heading', { level: 2, name: venue, exact: true });

/** A way forward, never a button that can't be pressed. */
export async function expectFindAnother(page: Page) {
  await expect(page.getByRole('link', { name: 'Find another match', exact: true })).toBeVisible();
  await expect(page.getByRole('main').locator('button:disabled')).toHaveCount(0);
}

export const RAW_KEY = /\b(matches|matchRegistration|matchCreate|home|notifications)\.[a-zA-Z_]+/;

export const overflow = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
