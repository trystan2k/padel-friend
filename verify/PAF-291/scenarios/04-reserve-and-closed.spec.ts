import { test } from '../../../e2e/verify-fixture';
import {
  account,
  actionBar,
  expect,
  expectFindAnother,
  expectOnlyAnnounced,
  matchPath,
  region,
  visit
} from '../helpers';

test('04: reserve queue, moving up, limit and closed', async ({ actor, shot }) => {
  const organizer = await actor(account('s04-organizer'));
  const queue = await matchPath(organizer, 'Elm Queue Court');
  const limit = await matchPath(organizer, 'Elm Limit Court');
  const closed = await matchPath(organizer, 'Elm Closed Court');

  const joiner = await actor(account('s04-joiner'));
  await visit(joiner, queue);
  const main = joiner.getByRole('main');
  await expect(actionBar(joiner)).toContainText('You play if someone leaves.');
  await expect(main).toContainText('Full. You would be first in the queue.');
  await shot(joiner, 'SYMLa-reserve-open');
  await actionBar(joiner)
    .getByRole('button', { name: 'Join reserve queue', exact: true })
    .click();
  await expect(region(joiner, "You're reserve 1")).toContainText('You play if someone leaves.');
  await expect(main).not.toContainText('ready to play');
  await expect(main).not.toContainText("You're in Group");
  await expectOnlyAnnounced(joiner, "You've joined the match.");
  await shot(joiner, 't1ywa-reserve');

  const leaver = await actor(account('s04-leaver'));
  await visit(leaver, queue);
  await leaver.getByRole('button', { name: 'Leave match', exact: true }).click();
  await leaver.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(region(leaver, 'You left this match')).toBeVisible();

  // The page that stayed open says so by itself.
  await joiner.bringToFront();
  await expect(region(joiner, 'You moved up to playing')).toContainText(
    "A player left. You're now in Group 1.",
    { timeout: 30_000 }
  );
  await shot(joiner, 't1ywa-moved-up');

  await visit(joiner, limit);
  await expect(actionBar(joiner)).toContainText('This match has reached its limit.');
  await expectFindAnother(joiner);
  await shot(joiner, 'vZO5e-limit');

  await visit(joiner, closed);
  await expect(actionBar(joiner)).toContainText('Registration is closed. Groups are final.');
  await expectFindAnother(joiner);
  await shot(joiner, 'tYXlh-closed');

  await visit(leaver, closed);
  await expect(region(leaver, "You didn't get to play")).toContainText(
    'Registration closed before your group filled.'
  );
  await expectFindAnother(leaver);
  await expect(leaver.getByRole('main')).not.toContainText('ready to play');
  await shot(leaver, 't1ywa-did-not-play');
});
