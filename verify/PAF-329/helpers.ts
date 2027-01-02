import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { waitForHydratedPage } from '../../e2e/auth-helpers';
import { expect } from '../../e2e/verify-fixture';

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

export const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
export const main = (page: Page) => page.getByRole('main');
export const sheet = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

export const link = (page: Page, name: string | RegExp) =>
  page.getByRole('link', { name, exact: typeof name === 'string' });

/** Visible text only: closed disclosures keep their content in the page. */
export const text = (page: Page, value: string | RegExp) =>
  page.getByText(value, { exact: typeof value === 'string' }).filter({ visible: true });

export const tabs = (page: Page, name = 'Community sections') =>
  page.getByRole('navigation', { name, exact: true });

/** Calendar day in the communities' timezone, `days` from today. */
export const day = (days = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(
    new Date(Date.now() + days * 86_400_000)
  );

/** The community's address, choosing it in the switcher when another one is shown. */
export async function community(page: Page, name: string) {
  await visit(page, '/community');
  await expect(h1(page)).toBeVisible();
  if ((await h1(page).getAttribute('aria-label')) !== null) {
    if ((await h1(page).getAttribute('aria-label')) !== name) {
      await h1(page).getByRole('combobox').click();
      await page.getByRole('option', { name, exact: true }).click();
    }
    await expect(h1(page)).toHaveAttribute('aria-label', name);
  } else await expect(h1(page)).toContainText(name);
  const href = await tabs(page)
    .getByRole('link', { name: 'Leagues', exact: true })
    .getAttribute('href');
  return href!.replace(/\/leagues$/, '');
}

/** The address of a League, found by its name on the community's Leagues tab. */
export async function leaguePath(page: Page, base: string, name: string) {
  await visit(page, `${base}/leagues`);
  const row = page.getByRole('link', { name, exact: true });
  const active = page.getByRole('link', { name: 'Open standings', exact: true });
  const hero = page.getByRole('heading', { level: 2, name, exact: true });
  await expect(row.or(hero).first()).toBeVisible();
  const target = (await hero.isVisible()) ? active : row;
  return (await target.getAttribute('href'))!;
}
