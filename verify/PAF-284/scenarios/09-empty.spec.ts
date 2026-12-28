import { expect, test } from '../../../e2e/verify-fixture';
import { account, visit } from '../helpers';

test('289/290: empty states', async ({ actor, shot }) => {
  const player = await actor(account('s09-player'));
  const main = player.getByRole('main');

  await visit(player, '/matches/my');
  await expect(main.getByRole('heading', { name: 'No upcoming matches yet.' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Create match' })).toBeVisible();
  await shot(player, 'my-empty');
  await main.getByRole('link', { name: 'Find a match' }).click();
  await expect(player).toHaveURL(/\/matches$/);
  await visit(player, '/matches/my');
  await main.getByRole('link', { name: 'Create match' }).click();
  await expect(player).toHaveURL(/\/matches\/create/);

  await visit(player, '/matches/past');
  await expect(main.getByRole('heading', { name: 'No past matches yet.' })).toBeVisible();
  await shot(player, 'past-empty');
  await main.getByRole('link', { name: 'Find a match' }).click();
  await expect(player).toHaveURL(/\/matches$/);
});
