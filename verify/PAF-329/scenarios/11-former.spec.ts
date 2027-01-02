import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, h1, link, main, text, visit } from '../helpers';

const NOTICE = 'You’re no longer a member of Willow Padel. You can still see the leagues you played in.';

/** Match history, then the match report, then its League. */
async function openLeague(page: Page, name: string) {
  await visit(page, '/matches/past');
  await page.getByRole('link').filter({ hasText: name }).first().click();
  await expect(page).toHaveURL(/\/matches\/[^/]+\/groups\/[^/]+$/);
  await page.getByRole('link', { name: new RegExp(`^${name}`) }).click();
  await expect(page).toHaveURL(/\/leagues\/[0-9a-f-]{36}$/);
  await expect(page.getByText(NOTICE)).toBeVisible();
}

async function readOnly(page: Page) {
  await expect(page.getByRole('table')).toContainText('Sara Tena (you)');
  await expect(button(page, 'Manage')).toHaveCount(0);
  await expect(link(page, 'League statistics')).toHaveCount(0);
  await expect(link(page, 'Back to Leagues')).toHaveCount(0);
  await expect(main(page).locator('a[href^="/community"]')).toHaveCount(0);
  await expect(link(page, 'Back to match history')).toBeVisible();
}

test('11: former member', async ({ actor, shot, allowBrowserError }) => {
  allowBrowserError(/status of 40[34]|RANKING_FORBIDDEN/);
  const gone = await actor(account('s11-gone'));

  await openLeague(gone, 'Willow Spring');
  await expect(h1(gone)).toHaveText('You finished 1st');
  await readOnly(gone);
  await shot(gone, 'r9r34-finished');

  await openLeague(gone, 'Willow Autumn');
  await expect(h1(gone)).toHaveText('Willow Autumn');
  await expect(text(gone, '#3').first()).toBeVisible();
  await readOnly(gone);
  await shot(gone, 'r9r34-active');

  const base = new URL(gone.url()).pathname.replace(/\/leagues\/.*$/, '');
  await link(gone, 'Back to match history').click();
  await expect(gone).toHaveURL(/\/matches\/past$/);

  await visit(gone, `${base}/ranking`);
  await expect(text(gone, 'You are not an active member of this community.')).toBeVisible();
  await expect(main(gone)).not.toContainText(/Willow|Roc Sala|Toni/);
  await expect(main(gone).getByRole('list', { name: 'Members by level' })).toHaveCount(0);
});
