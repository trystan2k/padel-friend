import { expect, test } from '../../../e2e/verify-fixture';
import { account, expectOnFirstScreen, home, region } from '../helpers';

test('275/272: no match and no places, nothing invented', async ({ actor, shot }) => {
  const player = await actor(account('s07-player'));
  await home(player);
  const card = region(player, 'Next match');
  await expect(card.getByRole('heading', { name: 'No match planned yet' })).toBeVisible();
  await expect(card).toContainText('Pick a day and invite the group. 3 people play here.');
  await expectOnFirstScreen(card.getByRole('link', { name: 'Create a match' }));
  await expect(region(player, 'Places at your level')).toHaveCount(0);
  await expect(region(player, 'Needs your attention')).toHaveCount(0);
  const level = region(player, 'Your level');
  await expect(level).toContainText('3.80');
  await expect(level).not.toContainText('last match');
  await expect(level).not.toContainText('Level trend');
  await expect(level.locator('[data-level-chart]')).toHaveCount(0);
  await expect(level.getByRole('link', { name: /Padel & Amigos ranking/ })).toBeVisible();
  await shot(player, 'no-match');
  await card.getByRole('link', { name: 'Create a match' }).click();
  await expect(player).toHaveURL(/\/matches\/create/);
});
