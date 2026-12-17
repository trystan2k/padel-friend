import { expect, test } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { copies } from './matches-management-fixtures';
import { statisticsWorld, type StatisticsWorld } from './statistics-fixtures';

// Visual smoke: the statistics error state (an impossible date range is rejected by the shared
// validator), en light 390x844. The range is fixed in the URL, so the page carries no wall-clock text.
let w: StatisticsWorld;
test.use({ serviceWorkers: 'block' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(420_000);
  w = await statisticsWorld(browser);
});
test.afterAll(async () => {
  test.setTimeout(240_000);
  await w?.cleanup();
});

test('statistics error state renders the localized alert', async () => {
  test.setTimeout(240_000);
  const page = await w.f.page(w.actors['A'], 'en', 390, 'light', 844);
  await page.goto(`/players/${w.idOf('A')}?from=2026-10-05&through=2026-09-01`);
  await waitForHydratedPage(page);
  await expect(page.getByRole('alert')).toContainText(
    copies.en.statistics.errors.INVALID_STATISTICS_INPUT
  );
  await expect(page).toHaveScreenshot('player-error-state.png', {
    fullPage: true,
    maxDiffPixelRatio: 0.002
  });
});
