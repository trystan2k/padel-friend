import { test } from '../../../e2e/verify-fixture';
import {
  account,
  actionBar,
  expect,
  expectOnlyAnnounced,
  matchPath,
  region,
  venueHeading,
  visit
} from '../helpers';

const VENUE = 'Alder Central Court';
const ADDRESS = 'Calle del Aliso 12, Madrid';

test('01: players, time, place and one action before joining', async ({ actor, shot }) => {
  const organizer = await actor(account('s01-organizer'));
  const path = await matchPath(organizer, VENUE);
  const renamed = await matchPath(organizer, 'Alder Annex');

  const member = await actor(account('s01-member'));
  await visit(member, path);
  const main = member.getByRole('main');
  const title = member.getByRole('heading', { level: 1 });
  await expect(title).toContainText('7:00 PM');
  await expect(title).toContainText(VENUE);
  await expect(main).toContainText('Until 8:30 PM');

  // The filling group, with names and levels, and the place the member would take.
  await expect(member.getByRole('heading', { name: 'Group 2', exact: true })).toBeVisible();
  await expect(main).toContainText('2 places left');
  await expect(main).toContainText('Nora');
  await expect(main).toContainText('Hugo');
  await expect(main).toContainText('3.00');
  await expect(main).toContainText('4.00');
  await expect(main).toContainText('Your place');
  await expect(main).toContainText('With you, the group averages 3.50');
  await expect(main).toContainText('2.5–5.0');
  await expect(main).toContainText('€8.00');

  const also = region(member, 'Also playing');
  const first = also.getByRole('link', { name: 'Group 1 · 3.50' });
  await expect(first).toContainText('Olga, Bruno, Irene, Pablo');

  await expect(venueHeading(member, VENUE)).toBeVisible();
  await expect(main.getByText(ADDRESS, { exact: true })).toBeVisible();
  const details = region(member, 'Details');
  for (const text of [
    'Olga Ferrand',
    'Court 4, by the café',
    'Pay the organizer at the desk',
    'Bring a spare grip'
  ])
    await expect(details).toContainText(text);
  await expect(details).toContainText('Court bookedYes');

  // One action.
  await expect(actionBar(member)).toHaveCount(1);
  await expect(actionBar(member).getByRole('button')).toHaveText(['Join match']);
  await shot(member, 'fo8Zn-before-joining');

  await actionBar(member).getByRole('button', { name: 'Join match', exact: true }).click();
  await expect(actionBar(member).getByRole('button')).toHaveText(['Share match']);
  await expect(main).toContainText('Needs 1 more');
  await expect(actionBar(member)).toContainText('You play once one more player joins.');
  await expect(member.getByRole('heading', { name: 'Group 2', exact: true })).toBeVisible();
  // No status card after a direct join, and nothing says the member plays yet.
  await expect(member.locator('#match-registration-heading')).toHaveCount(0);
  await expect(main).not.toContainText('Your group is filling');
  await expect(main).not.toContainText("You're in Group");
  await expect(main).not.toContainText('ready to play');
  await expectOnlyAnnounced(member, "You've joined the match.");
  await shot(member, 'PNmYG-joined-filling');

  await visit(member, renamed);
  await expect(venueHeading(member, 'Alder Annex')).toBeVisible();
  await expect(member.getByRole('main')).not.toContainText('Calle del Olmo');
});
