import { expect, test } from '../../../e2e/verify-fixture';
import { account, home, region } from '../helpers';

test('275: switching community resets next match, places and rank', async ({ actor, shot }) => {
  const player = await actor(account('s10-player'));
  await home(player);
  const card = region(player, 'Next match');
  const level = region(player, 'Your level');
  const switcher = player.getByRole('combobox', { name: 'Switch community' });
  const expectCommunity = async (own: string, other: string, rank: number) => {
    await expect(switcher).toContainText(`${own} Padel`);
    await expect(card).toContainText(`${own} Next Court`);
    await expect(player.getByRole('main')).not.toContainText(`${other} Next Court`);
    await expect(
      level.getByRole('link', { name: `${own} Padel ranking: #${rank} of 4` })
    ).toBeVisible();
    await expect(level).not.toContainText(`${other} Padel`);
    // Both communities have a next match, so neither shows open places.
    await expect(region(player, 'Places at your level')).toHaveCount(0);
  };
  await expectCommunity('Alpha', 'Bravo', 1);
  await shot(player, 'alpha');
  await switcher.click();
  await player.getByRole('option', { name: 'Bravo Padel' }).click();
  await expectCommunity('Bravo', 'Alpha', 4);
  await shot(player, 'bravo');
  await switcher.click();
  await player.getByRole('option', { name: 'Alpha Padel' }).click();
  await expectCommunity('Alpha', 'Bravo', 1);
});
