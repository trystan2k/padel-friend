import { expect, test } from '../../../e2e/verify-fixture';
import {
  account,
  expectAvatars,
  expectCourt,
  home,
  openNextMatch,
  region
} from '../helpers';

test('276/274: pairs vanish after a player leaves, the promoted player gets the group', async ({
  actor,
  shot
}) => {
  const promoted = await actor(account('s03-promoted'));
  await home(promoted);
  // Reserve never gets a group.
  await expect(region(promoted, 'Next match')).toContainText(
    "You're on the reserve list, place 1"
  );
  await expect(
    region(promoted, 'Next match').getByRole('list', { name: 'Players in your group' })
  ).toHaveCount(0);
  await expect(
    region(promoted, 'Next match').getByRole('list', { name: 'Your side' })
  ).toHaveCount(0);

  const organizer = await actor(account('s03-organizer'));
  await home(organizer);
  await expectCourt(organizer, ['You', 'Ana'], ['Pedro', 'Carlos']);

  const leaver = await actor(account('s03-leaver'));
  await home(leaver);
  const path = await openNextMatch(leaver);
  await leaver.getByRole('button', { name: 'Leave match', exact: true }).click();
  await leaver.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(leaver.getByRole('dialog')).toHaveCount(0);
  await expect(leaver.getByText('You left this match.', { exact: false }).first()).toBeVisible();

  await home(organizer);
  await expectAvatars(organizer, ['You', 'Ana', 'Carlos', 'Marta']);
  await shot(organizer, 'organizer-home');
  expect(await openNextMatch(organizer)).toBe(path);
  await expect(organizer.getByText('The players changed. Set new pairs.')).toBeVisible();
  await expect(organizer.getByRole('button', { name: 'Set pairs', exact: true })).toBeVisible();
  await expect(region(organizer, 'Group 1')).toHaveCount(0);
  await shot(organizer, 'organizer-detail-outdated');

  await home(promoted);
  await expectAvatars(promoted, ['You', 'Laura', 'Ana', 'Carlos']);
  await expect(region(promoted, 'Next match')).toContainText('Group 1');
  await shot(promoted, 'promoted-home');
  await openNextMatch(promoted);
  await expect(region(promoted, 'Group 1')).toHaveCount(0);
});
