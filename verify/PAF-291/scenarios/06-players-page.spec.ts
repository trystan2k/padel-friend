import { expect, test } from '../../../e2e/verify-fixture';
import { account, matchPath, region, visit } from '../helpers';

test('06: Players page and pairs privacy', async ({ actor, shot }) => {
  const player = await actor(account('s06-player'));
  const paired = await matchPath(player, 'Gum Pairs Court');
  const queue = await matchPath(player, 'Gum Queue Court');
  const main = player.getByRole('main');
  const summary = (text: RegExp | string) => expect(main.getByText(text).first()).toBeVisible();

  await visit(player, paired);
  await expect(main).toContainText('Even match: both pairs average 3.50');
  await shot(player, 'ZCoJN-player-pairs');

  await player.getByRole('link', { name: 'All players', exact: true }).click();
  await expect(player).toHaveURL(new RegExp(paired + '/players$'));
  await summary(/8 playing$/);
  await expect(main).not.toContainText('reserve');
  await expect(region(player, 'Group 1')).toContainText('Team A');
  await expect(region(player, 'Group 3')).toContainText('Needs 2 more');
  await expect(player.getByRole('button', { name: /^Actions for/ })).toHaveCount(0);
  await shot(player, 'xC04T-players-groups');
  await player.getByRole('link', { name: 'Back to the match', exact: true }).click();
  await expect(player).toHaveURL(new RegExp(paired + '$'));

  await region(player, 'Also playing').getByRole('link', { name: 'Group 2' }).click();
  await expect(player).toHaveURL(new RegExp(paired + '/players#group-2$'));
  await expect(player.getByRole('heading', { name: 'Group 2', exact: true })).toBeFocused();

  // Direct address.
  await visit(player, `${queue}/players`);
  await summary(/4 playing, 2 reserve$/);
  await expect(region(player, 'Reserve queue').getByRole('listitem')).toHaveCount(2);
  await expect(player.getByRole('button', { name: /^Actions for/ })).toHaveCount(0);
  await shot(player, 'xC04T-players-queue');

  const organizer = await actor(account('s06-organizer'));
  await visit(organizer, `${paired}/players`);
  await expect(
    organizer.getByRole('button', { name: 'Actions for Marco Ibarra' })
  ).toBeVisible();
  await expect(organizer.getByRole('button', { name: /^Actions for/ })).toHaveCount(9);
  await shot(organizer, 'xC04T-players-organizer');

  const outsider = await actor(account('s06-outsider'));
  await visit(outsider, `${paired}/players`);
  const theirs = outsider.getByRole('main');
  await expect(theirs).toContainText('Marco Ibarra');
  await expect(theirs).toContainText('Laura Sanz');
  await expect(theirs).not.toContainText(/Team [AB]/);
  await expect(outsider.getByRole('button', { name: /^Actions for/ })).toHaveCount(0);
  await visit(outsider, paired);
  await expect(outsider.getByRole('main')).toContainText('Marco');
  await expect(outsider.getByRole('main')).not.toContainText(/Team [AB]|pairs average|Your side/);
});
