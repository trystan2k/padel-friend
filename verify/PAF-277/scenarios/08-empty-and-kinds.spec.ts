import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, matchPath, openDetail, region, rows, visit } from '../helpers';

test('280/281: empty inbox and the remaining kinds', async ({ actor, shot }) => {
  const newcomer = await actor(account('s08-new'));
  await visit(newcomer, '/notifications');
  await expect(newcomer.getByText('You’re all caught up', { exact: true })).toBeVisible();
  await expect(rows(newcomer)).toHaveCount(0);
  const next = region(newcomer, 'Next up');
  await expect(next).toContainText('Sunrise First Court');
  await expect(next.getByRole('link', { name: 'All matches' })).toBeVisible();
  await shot(newcomer, 'caught-up');
  await next.getByRole('link').filter({ hasText: 'Sunrise First Court' }).click();
  await expect(newcomer).toHaveURL(new RegExp(matchPath(8) + '$'));

  const member = await actor(account('s08-member'));
  await visit(member, '/notifications');
  const cancelled = rows(member).filter({ hasText: 'Match cancelled' });
  const changed = rows(member).filter({ hasText: 'Match details updated' });
  const declined = rows(member).filter({ hasText: 'Request declined' });
  const unavailable = rows(member).filter({
    hasText: 'This match notification is no longer available.'
  });
  const kinds = [
    { row: cancelled, detail: 'Cedar Cancelled Court', path: matchPath(81) },
    { row: changed, detail: 'Cedar Changed Court', path: matchPath(82) },
    { row: declined, detail: 'Willow Declined Court', path: matchPath(83) }
  ];
  for (const { row, detail } of kinds) {
    await expect(row).toHaveCount(1);
    await expect(row.locator('svg').first()).toBeVisible();
    await expect(row).toContainText(detail);
  }
  await expect(unavailable).toHaveCount(1);
  await expect(unavailable).toContainText('A new open match is available');
  await expect(unavailable.locator('svg').first()).toBeVisible();
  await expect(member.getByRole('main')).not.toContainText('Secret Garden Court');
  await shot(member, 'kinds');

  for (const { row, detail, path } of kinds) {
    await visit(member, '/notifications');
    await row.getByRole('link').click();
    await expect(member).toHaveURL(new RegExp(path + '$'));
    await waitForHydratedPage(member);
    await expect(member.getByRole('main')).toContainText(detail);
  }

  await visit(member, '/notifications');
  await openDetail(member, unavailable);
  const main = member.getByRole('main');
  await expect(
    main.getByRole('heading', { name: 'This notification target is no longer available.' })
  ).toBeVisible();
  await expect(main).not.toContainText('Secret Garden Court');
  await expect(main).not.toContainText('Hidden Garden Padel');
  await expect(main.getByRole('link', { name: /Open/ })).toHaveCount(0);
  await shot(member, 'unavailable');
});
