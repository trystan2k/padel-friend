import { expect, test } from '../../../e2e/verify-fixture';
import { account, expectOnFirstScreen, home, region } from '../helpers';

test('275/274: open places list only the joinable match, with places left', async ({
  actor,
  shot
}) => {
  const player = await actor(account('s06-player'));
  await home(player);
  const card = region(player, 'Next match');
  await expect(card.getByRole('heading', { name: 'Your court is waiting' })).toBeVisible();
  await expect(card).toContainText('1 match has a place at your level.');
  const places = region(player, 'Places at your level');
  await expect(places.getByRole('listitem')).toHaveCount(1);
  await expect(places.getByRole('listitem')).toContainText('Club de Padel Norte');
  await expect(places.getByRole('listitem')).toContainText('2 places left');
  await expect(places).not.toContainText('Full House Courts');
  await expect(places).not.toContainText('Elite Level Courts');
  const find = card.getByRole('link', { name: 'Find a match' });
  await expectOnFirstScreen(find);
  await shot(player, 'open-places');
  await find.click();
  await expect(player).toHaveURL(/\/matches(\?.*)?$/);
  await expect(player.getByText('Club de Padel Norte').first()).toBeVisible();
});
