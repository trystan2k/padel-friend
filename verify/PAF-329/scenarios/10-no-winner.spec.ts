import { expect, test } from '../../../e2e/verify-fixture';
import { account, community, h1, leaguePath, text, visit } from '../helpers';

test('10: finished without winner or results', async ({ actor, shot }) => {
  const admin = await actor(account('s10-admin'));
  const base = await community(admin, 'Pine Padel');

  await visit(admin, await leaguePath(admin, base, 'Pine Winter'));
  await expect(h1(admin)).toHaveText('Pine Winter ended without a winner');
  await expect(admin.getByRole('table').getByText("Didn't qualify")).toHaveCount(4);
  await expect(text(admin, '1st place')).toHaveCount(0);
  await expect(admin.getByRole('listitem').filter({ hasText: '1st place' })).toHaveCount(0);
  await shot(admin, 'lHFZp-no-winner');

  await visit(admin, await leaguePath(admin, base, 'Pine Summer'));
  await expect(h1(admin)).toHaveText('Pine Summer ended without results');
  await expect(text(admin, 'No results in this league')).toBeVisible();
  await expect(admin.getByRole('table')).toHaveCount(0);
  await expect(admin.getByRole('listitem').filter({ hasText: '1st place' })).toHaveCount(0);
  await shot(admin, 'P0Xm1h-no-results');
});
