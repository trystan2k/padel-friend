import type { Page } from '@playwright/test';
import { test } from '../../../e2e/verify-fixture';
import {
  account,
  actionBar,
  expect,
  expectFindAnother,
  hero,
  matchPath,
  region,
  visit
} from '../helpers';

const actions = (page: Page) => page.getByRole('button', { name: 'Actions', exact: true });

test('08: everything an organizer could do still works', async ({ actor, shot }) => {
  const organizer = await actor(account('s08-organizer'));
  const single = await matchPath(organizer, 'Ivy Single Court');
  const pairs = await matchPath(organizer, 'Ivy Pairs Court');
  const change = await matchPath(organizer, 'Ivy Change Court');

  // One group: the full list is still one row away.
  await visit(organizer, single);
  await expect(organizer.getByRole('link', { name: 'All players', exact: true })).toBeVisible();
  await expect(region(organizer, 'Also playing')).toHaveCount(0);
  await shot(organizer, 'W24p2-one-group');

  // Set, change and clear pairs.
  await visit(organizer, pairs);
  const set = organizer.getByRole('button', { name: 'Set pairs', exact: true });
  await expect(set).toBeVisible();
  // The Pairs card is what follows the hero.
  const belowHero = hero(organizer).locator('xpath=following-sibling::*[1]');
  await expect(belowHero.getByRole('region', { name: 'Pairs', exact: true })).toBeVisible();
  await shot(organizer, 'iMmhW-pairs-not-set');
  await set.click();
  const sheet = organizer.getByRole('dialog', { name: 'Set pairs' });
  await sheet.getByRole('radio').nth(0).click();
  await sheet.getByRole('button', { name: 'Save pairs', exact: true }).click();
  await expect(organizer.getByText('Pairs saved.')).toBeVisible();
  await organizer.getByRole('button', { name: 'Change pairs', exact: true }).click();
  await sheet.getByRole('radio').nth(1).click();
  await sheet.getByRole('button', { name: 'Save pairs', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await organizer.getByRole('button', { name: 'Change pairs', exact: true }).click();
  await expect(sheet.getByRole('radio').nth(1)).toBeChecked();
  await sheet.getByRole('button', { name: 'Clear pairs', exact: true }).click();
  await expect(organizer.getByText('Pairs cleared.')).toBeVisible();
  await expect(set).toBeVisible();

  // Edit the time: every accepted player is asked to confirm again.
  await visit(organizer, change);
  await organizer.getByRole('button', { name: 'Edit match details', exact: true }).click();
  const startsAt = organizer.locator('input[type="datetime-local"]').first();
  const before = await startsAt.inputValue();
  await startsAt.fill(before.replace('T19:', 'T20:'));
  await organizer.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(organizer.getByText(/^Match details saved\./)).toBeVisible();
  await organizer.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(organizer.getByRole('heading', { level: 1 })).toContainText('8:00 PM');

  const player = await actor(account('s08-player'));
  await visit(player, change);
  await expect(region(player, 'Not playing · awaiting reconfirmation')).toBeVisible();
  await player.getByRole('button', { name: 'Review changed terms' }).click();
  await expect(
    player.getByRole('button', { name: 'I confirm participation under these terms' })
  ).toBeVisible();

  // Add a player.
  await visit(organizer, change);
  await actions(organizer).click();
  await organizer.getByRole('menuitem', { name: 'Add player' }).click();
  const add = organizer.getByRole('dialog', { name: 'Add a player' });
  await add.getByRole('textbox', { name: 'Name' }).fill('Pilar Sendra');
  await add.getByRole('textbox', { name: 'Email' }).fill('verify.s08-added@example.com');
  await add.getByRole('slider', { name: 'Estimated level' }).fill('3.5');
  await add.getByRole('button', { name: 'Add player', exact: true }).click();
  await expect(organizer.getByText('Pilar Sendra was added and invited.')).toBeVisible();

  // Transfer is offered; cancel leaves a way forward.
  await visit(organizer, change);
  await actions(organizer).click();
  await expect(
    organizer.getByRole('menuitem', { name: 'Transfer organization' })
  ).toBeVisible();
  await organizer.getByRole('menuitem', { name: 'Cancel match' }).click();
  const cancel = organizer.getByRole('dialog', { name: 'Cancel this match?' });
  await cancel.getByRole('textbox').fill('The court is closed for repairs');
  await cancel.getByRole('button', { name: 'Cancel match', exact: true }).click();
  await expect(organizer.getByRole('heading', { name: 'Match cancelled' })).toBeVisible();
  await expect(actionBar(organizer)).toContainText('Find another match');
  await expectFindAnother(organizer);
  await shot(organizer, 'cancelled');
});
