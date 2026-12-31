import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

export type Locale = 'en' | 'es' | 'pt-BR';

export const copy = (locale: Locale) =>
  JSON.parse(
    readFileSync(new URL(`../../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
  );

/** What the browser reports for the requests these scenarios fail on purpose, and nothing else. */
export const INTERCEPTED = [
  /^http 500 (fetch|xhr) \S*\/_serverFn\//,
  /^console: Failed to load resource: .*status of 500.* @ \S*\/_serverFn\//
];

const SERVER_FUNCTIONS = '**/_serverFn/**';

/** Answers every server function the page calls with a server error; returns the recovery. */
export async function failReads(page: Page) {
  await page.route(SERVER_FUNCTIONS, async (route) => {
    // Slow enough for a busy button to be seen.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ status: 500, contentType: 'text/plain', body: 'OPERATION_FAILED' });
  });
  // Waits for the replies still being delayed: removing the route under them fails the run.
  return () => page.unrouteAll({ behavior: 'wait' });
}

/** A page that is returned to reads again. */
export const leaveAndReturn = (page: Page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  });
