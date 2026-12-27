import { expect, test } from '../../../e2e/verify-fixture';
import {
  account,
  expectAvatars,
  expectCourt,
  expectOnFirstScreen,
  home,
  openNextMatch,
  region
} from '../helpers';

test('276/275/274: pairs set with the keyboard put the court on the player Home', async ({
  actor,
  shot
}) => {
  const player = await actor(account('s01-player'));
  await home(player);
  await expectAvatars(player, ['You', 'Ana', 'Pedro', 'Carlos']);
  await expect(region(player, 'Next match')).toContainText('Group 1');
  await expect(region(player, 'Next match')).toContainText('4/4 playing');
  await shot(player, 'player-home-unpaired');

  const organizer = await actor(account('s01-organizer'));
  await home(organizer);
  // The caller's own group, also for the organizer who plays.
  await expectAvatars(organizer, ['You', 'Tomas', 'Pedro', 'Carlos']);
  await openNextMatch(organizer);
  const set = organizer.getByRole('button', { name: 'Set pairs', exact: true });
  await expect(set).toBeVisible();
  await expect(organizer.getByText('No pairs yet for Group 1.')).toBeVisible();
  await shot(organizer, 'organizer-detail-unpaired');

  await set.focus();
  await organizer.keyboard.press('Enter');
  const sheet = organizer.getByRole('dialog', { name: 'Set pairs' });
  await expect(sheet).toBeVisible();
  const radios = sheet.getByRole('radio');
  await expect(radios).toHaveCount(3);
  const focused = (locator: typeof sheet) =>
    locator.evaluate((node) => node === document.activeElement);
  for (let i = 0; i < 8 && !(await focused(radios.nth(0))); i += 1)
    await organizer.keyboard.press('Tab');
  await expect(radios.nth(0)).toBeFocused();
  await organizer.keyboard.press('ArrowDown');
  await organizer.keyboard.press('ArrowDown');
  await expect(radios.nth(2)).toBeChecked();
  await shot(organizer, 'sheet');
  const save = sheet.getByRole('button', { name: 'Save pairs' });
  for (let i = 0; i < 8 && !(await focused(save)); i += 1) await organizer.keyboard.press('Tab');
  await expect(save).toBeFocused();
  await organizer.keyboard.press('Enter');
  await expect(organizer.getByRole('dialog')).toHaveCount(0);
  await expect(organizer.getByText('Pairs saved.')).toBeVisible();
  await expect(organizer.getByRole('button', { name: 'Change pairs' })).toBeVisible();
  await expect(region(organizer, 'Group 1')).toBeVisible();
  await shot(organizer, 'organizer-detail-paired');

  await home(player);
  // Split three: Tomas and Pedro against Ana and Carlos, the caller's pair on the left.
  await expectCourt(player, ['You', 'Pedro'], ['Ana', 'Carlos']);
  await expect(region(player, 'Next match')).toContainText('Pairs average 3.70 and 3.90');
  const open = region(player, 'Next match').getByRole('link', { name: 'Open match' });
  await expectOnFirstScreen(open);
  const directions = region(player, 'Next match').getByRole('link', {
    name: 'Directions to Padel Indoor Madrid (opens in a new tab)'
  });
  await expectOnFirstScreen(directions);
  await expect(directions).toHaveAttribute('href', 'https://www.google.com/maps/search/Madrid');
  await expect(directions).toHaveAttribute('target', '_blank');
  await shot(player, 'player-home-paired');

  await openNextMatch(player);
  await expect(region(player, 'Group 1')).toContainText('4/4 playing');
  await expect(player.getByRole('button', { name: /pairs/i })).toHaveCount(0);
  await shot(player, 'player-detail-paired');
});
