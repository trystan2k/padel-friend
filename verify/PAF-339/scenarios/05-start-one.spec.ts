import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, h1, main, text, visit } from '../helpers';

const NAME = 'Torrent Nebula Club';

test('05: no matches and start one', async ({ actor, shot }) => {
  const player = await actor(account('s05-player'));
  await visit(player, '/community/find');
  const search = player.getByRole('searchbox', { name: 'Search community' });
  const typed = async () => {
    await search.fill(NAME);
    await expect(text(player, `No “${NAME}” here`)).toBeVisible();
  };

  await typed();
  await expect(
    text(player, 'It may be private. Ask someone inside to invite you, or start your own.')
  ).toBeVisible();
  await shot(player, 'HZxAl-no-matches');
  // The one with a label: the field has its own clear icon with the same name.
  await button(player, 'Clear search').filter({ hasText: 'Clear search' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();

  await typed();
  await button(player, 'Start one').click();
  await expect(player).toHaveURL(/view=create/);
  await expect(h1(player)).toHaveText('Start a community');
  const name = player.getByLabel('Name', { exact: true });
  await expect(name).toHaveValue(NAME);
  await expect(main(player)).not.toContainText(/step|3 of 3/i);
  await shot(player, 'create-with-name');

  await button(player, 'Back').click();
  await expect(h1(player)).toHaveText('Find a community');
  await expect(search).toHaveValue(NAME);

  await button(player, 'Start one').click();
  await expect(name).toHaveValue(NAME);
  // Private, so that it is not offered to the players of other scenarios.
  await player.getByRole('radio', { name: /^Private/ }).click();
  await button(player, 'Create community').click();
  await expect(player).toHaveURL(/\/community\/[0-9a-f-]{36}$/);
  await expect(h1(player)).toContainText(NAME);
});

test('05: a filter with nothing under it offers Show all', async ({ actor, shot }) => {
  const player = await actor(account('s05-filter'));
  await visit(player, '/community/find');
  const chip = (name: string) => player.getByRole('radio', { name, exact: true });
  await chip('By request').click();
  await expect(chip('By request')).toBeChecked();
  await expect(text(player, 'Nothing under “By request”')).toBeVisible();
  await shot(player, 'Hv6rb-empty-filter');
  await button(player, 'Show all').click();
  await expect(chip('All')).toBeChecked();
  await expect(
    player.getByRole('heading', { level: 2, name: 'Public communities' })
  ).toBeVisible();
});
