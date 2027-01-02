import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, community, h1, leaguePath, link, main, tabs, visit } from '../helpers';

const top = async (page: Page) => {
  await expect(tabs(page)).toBeVisible();
  await expect(h1(page)).toContainText('Cedar Padel');
  await page.evaluate(() => document.fonts.ready);
  return (await tabs(page).boundingBox())!.y;
};

test('02: only members read it; one header', async ({ actor, shot }) => {
  const admin = await actor(account('s02-admin'));
  const base = await community(admin, 'Cedar Padel');
  const league = await leaguePath(admin, base, 'Cedar Season');
  await visit(admin, base);
  const gear = link(admin, 'Community settings');
  const overview = await top(admin);
  await expect(gear).toBeVisible();
  await shot(admin, 'header-overview');

  await tabs(admin).getByRole('link', { name: 'Ranking', exact: true }).click();
  await expect(admin).toHaveURL(/\/ranking$/);
  await expect(admin.getByRole('list', { name: 'Members by level' })).toBeVisible();
  expect(await top(admin), 'tabs on Ranking').toBe(overview);
  await expect(gear).toHaveCount(0);
  await shot(admin, 'header-ranking');

  await tabs(admin).getByRole('link', { name: 'Leagues', exact: true }).click();
  await expect(admin).toHaveURL(/\/leagues$/);
  await expect(link(admin, 'Open standings')).toBeVisible();
  expect(await top(admin), 'tabs on Leagues').toBe(overview);
  await expect(gear).toHaveCount(0);
  await shot(admin, 'Fj5bc-header-leagues');

  await admin.goBack();
  await expect(admin).toHaveURL(/\/ranking$/);
  await admin.goBack();
  await expect(admin).toHaveURL(new RegExp(`${base}$`));
  await gear.click();
  await expect(admin).toHaveURL(new RegExp(`${base}/admin/settings$`));

  const outsider = await actor(account('s02-outsider'));
  for (const [name, path] of [
    ['ranking', `${base}/ranking`],
    ['leagues', `${base}/leagues`],
    ['league', league]
  ] as const) {
    await visit(outsider, path);
    await expect(
      outsider.getByText(/You are not an active member|League not available/).first()
    ).toBeVisible();
    await expect(main(outsider)).not.toContainText(/Cedar|Irene|Mateo|Nora/);
    await expect(main(outsider).getByRole('table')).toHaveCount(0);
    await expect(main(outsider).getByRole('list', { name: 'Members by level' })).toHaveCount(0);
    await shot(outsider, `outsider-${name}`);
  }
});
