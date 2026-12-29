import { expect, test } from '../../../e2e/verify-fixture';
import { account, actionBar, matchPath, visit } from '../helpers';

test('02: join the community from the match', async ({ actor, shot }) => {
  const admin = await actor(account('s02-admin'));
  const open = await matchPath(admin, 'Cedar Open Court');
  const approval = await matchPath(admin, 'Cedar Approval Court');

  const newcomer = await actor(account('s02-newcomer'));
  await visit(newcomer, open);
  const bar = actionBar(newcomer);
  await expect(newcomer.getByRole('main')).toContainText('Hosts this match · members only');
  const join = bar.getByRole('button', { name: 'Join Cedar Open Club to play', exact: true });
  await expect(join).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Join match' })).toHaveCount(0);
  await shot(newcomer, 'JLqMT-not-a-member');
  await join.click();
  await expect(newcomer.getByText("You're now a member of Cedar Open Club.")).toBeVisible();
  const match = bar.getByRole('button', { name: 'Join match', exact: true });
  await expect(match).toBeFocused();
  await match.click();
  await expect(bar.getByRole('button', { name: 'Share match', exact: true })).toBeVisible();

  const asker = await actor(account('s02-asker'));
  await visit(asker, approval);
  await actionBar(asker)
    .getByRole('button', { name: 'Ask to join Cedar Approval Club', exact: true })
    .click();
  const checking = 'Cedar Approval Club is checking your request';
  await expect(actionBar(asker)).toContainText(checking);
  await expect(asker.getByRole('button', { name: 'Join match' })).toHaveCount(0);
  await shot(asker, 'JLqMT-request-checking');
  await visit(asker, approval);
  await expect(actionBar(asker)).toContainText(checking);
  await expect(asker.getByRole('button', { name: 'Join match' })).toHaveCount(0);
});
