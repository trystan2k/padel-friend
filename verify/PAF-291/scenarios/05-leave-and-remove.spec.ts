import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, expectFindAnother, matchPath, region, visit } from '../helpers';

const rejoin = (page: Page) => page.getByRole('button', { name: 'Rejoin', exact: true });

test('05: leave, rejoin and removal reason', async ({ actor, shot }) => {
  const organizer = await actor(account('s05-organizer'));
  const open = await matchPath(organizer, 'Fir Open Court');
  const closed = await matchPath(organizer, 'Fir Closed Court');

  const player = await actor(account('s05-player'));
  await visit(player, open);
  await player.getByRole('button', { name: 'Leave match', exact: true }).click();
  const dialog = player.getByRole('dialog', { name: 'Leave this match?' });
  await expect(dialog).toContainText('Your place will be released.');
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(region(player, 'You left this match')).toBeVisible();
  await expect(rejoin(player)).toBeEnabled();
  await shot(player, 'Lo5ki-left-can-rejoin');
  await rejoin(player).click();
  await expect(player.getByRole('button', { name: 'Share match', exact: true })).toBeVisible();
  await expect(region(player, 'You left this match')).toHaveCount(0);

  await visit(organizer, `${open}/players`);
  await organizer.getByRole('button', { name: 'Actions for Noa Vega' }).click();
  await organizer.getByRole('menuitem', { name: 'Remove player' }).click();
  const removal = organizer.getByRole('dialog', { name: 'Remove Noa Vega?' });
  await removal.getByRole('textbox').fill('Playing with a smaller group');
  await removal.getByRole('button', { name: 'Remove player', exact: true }).click();
  await expect(removal).toHaveCount(0);
  await expect(organizer.getByRole('main')).not.toContainText('Noa Vega');

  const removed = await actor(account('s05-removed'));
  await visit(removed, open);
  await expect(region(removed, 'The organizer removed you')).toContainText(
    'Reason: Playing with a smaller group'
  );
  await expect(rejoin(removed)).toBeEnabled();
  await shot(removed, 'rnFT7-removed-can-rejoin');
  await rejoin(removed).click();
  await expect(removed.getByRole('button', { name: 'Share match', exact: true })).toBeVisible();

  await visit(player, closed);
  await expect(region(player, 'You left this match')).toBeVisible();
  await expect(rejoin(player)).toHaveCount(0);
  await expectFindAnother(player);
  await shot(player, 'qdCyr-left-closed');

  await visit(removed, closed);
  await expect(region(removed, 'The organizer removed you')).toContainText(
    'Reason: Court changed to a smaller one'
  );
  await expect(rejoin(removed)).toHaveCount(0);
  await expectFindAnother(removed);
  await shot(removed, 'L54S5-removed-closed');
});
