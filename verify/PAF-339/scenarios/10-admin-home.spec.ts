import { expect, test } from '../../../e2e/verify-fixture';
import { account, communityPath, h1, link, region, text, visit } from '../helpers';

test('10: community home, admin', async ({ actor, shot }) => {
  const admin = await actor(account('s10-admin'));
  const base = await communityPath(admin, 'Cypress Yard');
  await visit(admin, base);

  const requests = region(admin, 'Join requests').getByRole('link', {
    name: '3 people want to join'
  });
  await expect(requests).toBeVisible();
  await expect(
    region(admin, 'About this community').getByRole('listitem')
  ).toHaveText(['Private', 'Madrid', '3 members', 'Admin']);
  const upcoming = region(admin, 'Upcoming matches');
  await expect(upcoming).toContainText('No match planned yet');
  await expect(upcoming.getByRole('link', { name: 'Invite players' })).toBeVisible();
  await expect(upcoming.getByRole('link', { name: 'Create match' })).toBeVisible();
  await expect(link(admin, 'Community settings')).toHaveCount(0);
  const run = region(admin, 'Run the community');
  await expect(run.getByRole('link')).toHaveCount(5);
  await shot(admin, 'ZkM7i-admin');

  for (const [row, path, title] of [
    ['Members', '/admin/members', 'Members'],
    ['Saved venues', '/admin/venues', 'Saved venues'],
    ['Settings', '/admin/settings', 'Settings'],
    ['Activity log', '/admin/audit', 'Activity log'],
    ['Result repairs', '/repairs', /.+/]
  ] as const) {
    await run.getByRole('link', { name: row, exact: true }).click();
    await expect(admin).toHaveURL(new RegExp(`${base}${path}$`));
    await expect(h1(admin)).toHaveText(title);
    await admin.goBack();
    await expect(run).toBeVisible();
  }

  await upcoming.getByRole('link', { name: 'Invite players' }).click();
  await expect(admin).toHaveURL(new RegExp(`${base}/admin/members$`));
  await admin.goBack();
  await upcoming.getByRole('link', { name: 'Create match' }).click();
  await expect(admin).toHaveURL(/\/matches\/create/);

  await visit(admin, base);
  await requests.click();
  await expect(admin).toHaveURL(new RegExp(`${base}/admin/requests$`));
  await expect(admin.getByTestId('community-request-card')).toHaveCount(3);

  // The same count on Home.
  await visit(admin, '/dashboard');
  await expect(text(admin, 'No match planned yet')).toBeVisible();
  const home = link(admin, '3 people want to join');
  await expect(home).toBeVisible();
  await shot(admin, 'tcgh1-home-admin');
  await home.click();
  await expect(admin).toHaveURL(new RegExp(`${base}/admin/requests$`));

  // Being found by admins is a setting of the player, on Me.
  await visit(admin, '/me');
  const found = admin.getByRole('switch', {
    name: 'Allow private-community Admins to find my display name'
  });
  await expect(found).not.toBeChecked();
  await shot(admin, 'my4FP-me');
  await found.click();
  await expect(text(admin, 'Discoverability preference saved.')).toBeVisible();
  await admin.reload();
  await expect(found).toBeChecked();
});
