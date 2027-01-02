import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, community, h1, leaguePath, link, sheet, text, visit } from '../helpers';

test('08: active league and no results', async ({ actor, shot }) => {
  const member = await actor(account('s08-member'));
  const base = await community(member, 'Falcon Padel');
  await visit(member, await leaguePath(member, base, 'Falcon League'));

  // Vera: 2 wins, 0 losses. Uma (the viewer): 2 wins, 1 loss. Beating Vera makes it 3 to 2.
  await expect(h1(member)).toHaveText('Beat Vera and you lead');
  await expect(text(member, '#2').first()).toBeVisible();
  await expect(text(member, 'of 8 players')).toBeVisible();
  await expect(text(member, 'Level on wins with Vera')).toBeVisible();
  await expect(link(member, 'Next league match')).toContainText('Falcon Next Court');
  const rows = member.getByRole('table').locator('tbody tr');
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(0)).toContainText('Vera Olmo');
  await expect(rows.nth(1)).toContainText('Uma Casas (you)');
  await expect(link(member, 'League statistics')).toBeVisible();
  const about = button(member, 'About this league');
  await expect(about).toHaveAttribute('aria-expanded', 'false');
  await expect(button(member, 'Manage')).toHaveCount(0);
  await shot(member, 'ywfn7-active');

  await button(member, 'Show all 8 players').click();
  await expect(rows).toHaveCount(8);
  const all = button(member, 'All stats');
  await all.click();
  await expect(member.getByRole('columnheader', { name: 'Sets lost' })).toBeVisible();
  await expect(rows).toHaveCount(8);
  await shot(member, 'all-stats');
  await button(member, 'Fewer stats').click();
  await about.click();
  await expect(text(member, 'Matches for award')).toBeVisible();
  await shot(member, 'fr9le-about-open');

  const admin = await actor(account('s08-admin'));
  await community(admin, 'Falcon Padel');
  await visit(admin, await leaguePath(admin, base, 'Falcon League'));
  await button(admin, 'Manage').click();
  await expect(sheet(admin).getByRole('button', { name: /^Edit league/ })).toBeVisible();
  await expect(sheet(admin).getByRole('button', { name: /^End league/ })).toHaveCount(0);
  await shot(admin, 'manage-fixed-date');

  const nest = await community(member, 'Falcon Nest');
  await visit(member, await leaguePath(member, nest, 'Nest League'));
  await expect(h1(member)).toHaveText('Everyone starts at zero');
  await expect(text(member, 'No results yet')).toBeVisible();
  await expect(link(member, 'Create match')).toBeVisible();
  await shot(member, 'DGxOS-no-results');
});
