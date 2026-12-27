import { expect, test } from '../../../e2e/verify-fixture';
import { account, home, region } from '../helpers';

test('275: a reserve sees their place and no court or group', async ({ actor, shot }) => {
  const reserve = await actor(account('s04-reserve'));
  await home(reserve);
  const card = region(reserve, 'Next match');
  await expect(card).toContainText("You're on the reserve list, place 1");
  await expect(card).toContainText('5 players confirmed');
  await expect(card).not.toContainText('Group 1');
  await expect(card.getByRole('list')).toHaveCount(0);
  await expect(card.getByRole('link', { name: 'Open match' })).toBeInViewport({ ratio: 1 });
  await shot(reserve, 'reserve-home');
});
