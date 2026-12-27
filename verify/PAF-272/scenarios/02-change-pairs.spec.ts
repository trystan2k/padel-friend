import { expect, test } from '../../../e2e/verify-fixture';
import {
  account,
  expectAvatars,
  expectCourt,
  home,
  openNextMatch,
  pairButtons,
  region
} from '../helpers';

test('276: the organizer changes and clears pairs, a player cannot', async ({ actor, shot }) => {
  const player = await actor(account('s02-player'));
  await home(player);
  await expectCourt(player, ['You', 'Ana'], ['Pedro', 'Carlos']);
  const path = await openNextMatch(player);
  await expect(region(player, 'Group 1')).toBeVisible();
  await expect(pairButtons(player)).toHaveCount(0);
  await shot(player, 'player-detail');

  const organizer = await actor(account('s02-organizer'));
  await home(organizer);
  expect(await openNextMatch(organizer)).toBe(path);
  const change = organizer.getByRole('button', { name: 'Change pairs' });
  await expect(change).toBeVisible();
  await shot(organizer, 'organizer-detail-paired');
  await change.click();
  const sheet = organizer.getByRole('dialog', { name: 'Set pairs' });
  await expect(sheet.getByRole('radio').nth(0)).toBeChecked();
  await expect(sheet.getByRole('button', { name: 'Clear pairs' })).toBeVisible();
  await shot(organizer, 'sheet-change');
  // Ana and Pedro against Tomas and Carlos.
  await sheet.getByRole('radio').nth(1).click();
  await sheet.getByRole('button', { name: 'Save pairs' }).click();
  await expect(organizer.getByRole('dialog')).toHaveCount(0);
  await expect(organizer.getByText('Pairs saved.')).toBeVisible();

  await home(player);
  await expectCourt(player, ['You', 'Carlos'], ['Ana', 'Pedro']);
  await shot(player, 'player-home-changed');

  await change.click();
  await sheet.getByRole('button', { name: 'Clear pairs' }).click();
  await expect(organizer.getByRole('dialog')).toHaveCount(0);
  await expect(organizer.getByText('Pairs cleared.')).toBeVisible();
  await expect(organizer.getByRole('button', { name: 'Set pairs', exact: true })).toBeVisible();
  await expect(region(organizer, 'Group 1')).toHaveCount(0);

  await home(player);
  await expectAvatars(player, ['You', 'Ana', 'Pedro', 'Carlos']);
  await shot(player, 'player-home-cleared');
  await openNextMatch(player);
  await expect(region(player, 'Group 1')).toHaveCount(0);
  await expect(pairButtons(player)).toHaveCount(0);
});
