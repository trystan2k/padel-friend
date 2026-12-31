import { expect, type Page } from '@playwright/test';

/** Waits for the root React effect, not a timing-based animation-frame proxy. */
export async function waitForHydratedPage(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  // Hydration is CPU-starved under deliberate saturation (AC1 runs NCPU-2 spinners): client JS can
  // take tens of seconds to flip the attribute. The attribute stays the authoritative condition —
  // the ceiling is readiness headroom, not a defect oracle, so a still-unhydrated page fails loudly.
  await expect(page.locator('html')).toHaveAttribute('data-app-hydrated', 'true', {
    timeout: 45_000
  });
}

/**
 * Leaves the page and returns to it, which is when a mounted page reads again. Headless pages are
 * never really left, so the two events are raised by hand.
 */
export async function returnToPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  });
}

/** Captures the full-document auth response and requires a successful destination response. */
export async function submitAndWaitForAuthDestination(
  page: Page,
  destination: RegExp,
  submit: () => Promise<void>
): Promise<void> {
  const navigation = page.waitForNavigation({ waitUntil: 'domcontentloaded' });
  await submit();
  const response = await navigation;
  if (!response) throw new Error('Expected a full-document response after authentication');

  expect(
    response.status(),
    `Auth destination returned ${response.status()} at ${response.url()}`
  ).toBeLessThan(400);
  // Auth roundtrip exceeds the 5s default under full-suite load; the URL stays the authoritative condition.
  await expect(page).toHaveURL(destination, { timeout: 15_000 });
}
