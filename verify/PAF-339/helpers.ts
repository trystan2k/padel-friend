import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { waitForHydratedPage } from '../../e2e/auth-helpers';
import { expect } from '../../e2e/verify-fixture';

export const SERVER = '**/_serverFn/**';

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

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

export const link = (page: Page, name: string | RegExp) =>
  page.getByRole('link', { name, exact: typeof name === 'string' });

export const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** Visible text only: what a switch leaves behind is hidden, not removed. */
export const text = (page: Page, value: string | RegExp) =>
  page.getByText(value, { exact: typeof value === 'string' }).filter({ visible: true });

/** A row of the steps on a waiting page: its title, then its state for screen readers. */
export const step = (page: Page, title: string, state: 'done' | 'current step' | 'next step') =>
  page.getByRole('listitem').filter({ hasText: `${title} (${state})` });

export const tabBar = (page: Page) =>
  page.getByRole('navigation', { name: 'Main navigation', exact: true });

/** The button that names the community on screen. */
export const switcher = (page: Page, name: string) => button(page, `${name}, switch community`);

export const sheet = (page: Page) => page.getByRole('dialog', { name: 'Your communities' });

/** The communities of the sheet the player can switch to, in order. */
export const choices = (page: Page) =>
  sheet(page).getByRole('list', { name: 'Your communities' }).getByRole('button');

export const choice = (page: Page, name: string) =>
  sheet(page).getByRole('button', { name, exact: true });

export async function openSwitcher(page: Page, current: string) {
  await switcher(page, current).click();
  await expect(sheet(page)).toBeVisible();
}

/** Switches from `current` to `name` and waits until its data is there. */
export async function switchTo(page: Page, current: string, name: string) {
  await openSwitcher(page, current);
  await choice(page, name).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByText(`Now showing ${name}`, { exact: true })).toBeAttached();
}

/** Opens the Community tab of one of the player's communities and returns its address. */
export async function communityPath(page: Page, name: string) {
  await visit(page, '/community');
  const current = (await h1(page).getAttribute('aria-label'))!;
  if (current !== name) await switchTo(page, current, name);
  await expect(h1(page)).toHaveAttribute('aria-label', name);
  const href = await page
    .getByRole('navigation', { name: 'Community sections' })
    .getByRole('link', { name: 'Leagues', exact: true })
    .getAttribute('href');
  return href!.replace(/\/leagues$/, '');
}

/** Holds the server reads that `matches` picks until `release` or `abort`. */
export async function holdReads(page: Page, matches: (url: string) => boolean = () => true) {
  let open!: (outcome: 'continue' | 'abort') => void;
  const decision = new Promise<'continue' | 'abort'>((resolve) => (open = resolve));
  let held = 0;
  let settled = false;
  await page.route(SERVER, async (route) => {
    if (settled || !matches(decodeURIComponent(route.request().url()))) return route.continue();
    held += 1;
    return (await decision) === 'abort' ? route.abort() : route.continue();
  });
  // The route stays: removing it while reads are on hold would handle them twice.
  const settle = (outcome: 'continue' | 'abort') => {
    settled = true;
    open(outcome);
  };
  return {
    count: () => held,
    release: () => settle('continue'),
    abort: () => settle('abort')
  };
}
