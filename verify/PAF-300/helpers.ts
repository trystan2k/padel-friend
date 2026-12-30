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

const MATCH_ID = /\/matches\/([0-9a-f]{8}-[0-9a-f-]{27})/;

/**
 * The address of a match, found by its venue in the player's own lists. A result to review names
 * the venue only in its link's accessible name, and some sent results are only in the inbox.
 */
export async function matchPath(page: Page, venue: string) {
  for (const list of ['/matches/past', '/notifications', '/matches/my', '/matches']) {
    await visit(page, list);
    const links = page
      .locator('main a[href]')
      .filter({ hasText: venue })
      .or(page.locator(`main a[href][aria-label*="${venue}"]`))
      .or(page.locator('main [data-notification-id]').filter({ hasText: venue }).locator('a[href]'));
    for (const link of await links.all()) {
      const id = MATCH_ID.exec((await link.getAttribute('href')) ?? '')?.[1];
      if (id) return `/matches/${id}`;
    }
  }
  throw new Error('No link to the match at ' + venue);
}

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

export const link = (page: Page, name: string | RegExp) =>
  page.getByRole('link', { name, exact: typeof name === 'string' });

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name, exact: typeof name === 'string' });

export const h1 = (page: Page) => page.getByRole('heading', { level: 1 });

export const main = (page: Page) => page.getByRole('main');

/** Visible text only: closed disclosures keep their content in the page. */
export const text = (page: Page, value: string | RegExp) =>
  page.getByText(value, { exact: typeof value === 'string' }).filter({ visible: true });

export const setFields = (page: Page, set: number) =>
  page.getByRole('group', { name: `Set ${set}`, exact: true }).getByRole('textbox');

/** Types one set, the viewer's pair first. */
export async function enterSet(page: Page, set: number, first: number, second: number) {
  const fields = setFields(page, set);
  await fields.nth(0).fill(String(first));
  await fields.nth(1).fill(String(second));
  await fields.nth(1).blur();
}

/** A wall time in Madrid, `p_ago` before now, as a datetime-local value. */
export const madrid = (ago: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    dateStyle: 'short',
    timeStyle: 'short'
  })
    .format(Date.now() - ago)
    .replace(' ', 'T');

export const sheet = (page: Page) => page.getByRole('dialog');

/** On the review step: opens the sheet, fills time and court, saves. */
export async function setPlayed(page: Page, court = 'Court 2', ago = 2 * 3_600_000) {
  await button(page, /Add the time you played|^Played (at |\d)/).click();
  await sheet(page).getByLabel('Played on (Europe/Madrid)').fill(madrid(ago));
  await sheet(page).getByLabel('Court', { exact: true }).fill(court);
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page)).toBeHidden();
}

/** From the record address to the review step, with each set as the viewer reads it. */
export async function recordToReview(page: Page, path: string, sets: [number, number][]) {
  await visit(page, `${path}/record`);
  await button(page, 'Continue').click();
  for (const [index, [a, b]] of sets.entries()) await enterSet(page, index + 1, a, b);
  await button(page, 'Review result').click();
  await expect(h1(page)).toHaveText('Check and send');
  await setPlayed(page);
}

export async function send(page: Page) {
  await button(page, 'Send result').click();
  await expect(page).not.toHaveURL(/\/record/);
  await expect(h1(page)).toHaveText('Result sent');
}

export async function approve(page: Page, path: string) {
  await visit(page, path);
  await expect(h1(page)).toHaveText('Is this score right?');
  await button(page, 'Approve result').click();
}

export const RAW_KEY = /\b(matches|statistics|notifications|pwa|matchRegistration)\.[a-zA-Z_]+\.?/;

export const overflow = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
