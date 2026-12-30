import type { Page } from '@playwright/test';
import { test } from '../../../e2e/verify-fixture';
import {
  account,
  actionBar,
  copy,
  expect,
  expectFindAnother,
  expectOnlyAnnounced,
  matchPath,
  region,
  visit
} from '../helpers';

const FRIENDLY = 'Dogwood Friendly Court';
const UNRANKED = 'Dogwood Unranked Court';
const RETURNING = 'Dogwood Returning Court';
const REFUSED = 'Dogwood Refused Court';
const create = copy('en').matchCreate;
const fields = create.fields;
// A real, decodable 1x1 PNG.
const PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** A request holds no place: the court still has the organizer alone. */
async function expectNoPlaceHeld(page: Page) {
  const court = page.getByRole('list', { name: 'Group 1 players' });
  await expect(court).toContainText('Vera');
  await expect(court).not.toContainText('You');
  await expect(page.getByRole('main')).toContainText('3 places left');
}

test('03: request, approve, decline, request again', async ({ actor, shot }) => {
  const organizer = await actor(account('s03-organizer'));
  const friendly = await matchPath(organizer, FRIENDLY);
  const unranked = await matchPath(organizer, UNRANKED);

  const first = await actor(account('s03-first'));
  await visit(first, friendly);
  await expect(actionBar(first)).toContainText(
    'No place is held until the organizer approves.'
  );
  await shot(first, 'eYIgj-friendly-needs-approval');
  await actionBar(first).getByRole('button', { name: 'Request to play', exact: true }).click();
  const pending = region(first, 'Waiting for the organizer');
  await expect(pending).toContainText('No place is held until they approve.');
  await expectNoPlaceHeld(first);
  await expectOnlyAnnounced(first, 'Request sent to the organizer.');
  await shot(first, 'Za6r4-pending');

  const second = await actor(account('s03-second'));
  await visit(second, unranked);
  await shot(second, 'nNzWb-unranked-needs-approval');
  await actionBar(second).getByRole('button', { name: 'Request to play', exact: true }).click();
  await expect(region(second, 'Waiting for the organizer')).toBeVisible();

  await visit(organizer, friendly);
  await organizer.getByRole('button', { name: 'Approve request from Ivan Prieto' }).click();
  await expect(organizer.getByText('Request approved.')).toBeVisible();
  await visit(organizer, unranked);
  await organizer.getByRole('button', { name: 'Decline request from Celia Roman' }).click();
  await expect(organizer.getByText('Request declined.')).toBeVisible();

  await visit(first, friendly);
  await expect(region(first, 'Your group is filling')).toContainText(
    "We'll notify you when your group is complete."
  );
  await expect(first.getByRole('main')).not.toContainText("You're in Group");
  await expect(first.getByRole('main')).not.toContainText('ready to play');
  await shot(first, 'Za6r4-approved-filling');

  await visit(second, unranked);
  await expect(region(second, 'The organizer declined')).toBeVisible();
  await expectFindAnother(second);
  await expect(
    actionBar(second).getByRole('button', { name: 'Request again', exact: true })
  ).toBeEnabled();
  await shot(second, 'NWqBP-declined');

  // The organizer who left a match whose range now excludes them is seated at once.
  const returning = await actor(account('s03-returning'));
  const own = await matchPath(returning, RETURNING);
  await visit(returning, own);
  await expect(returning.getByRole('main')).toContainText('2.0–3.0');
  await expect(actionBar(returning)).not.toContainText('request');
  await actionBar(returning).getByRole('button', { name: 'Rejoin', exact: true }).click();
  await expect(actionBar(returning).getByRole('button')).toHaveText(['Share match']);
  const court = returning.getByRole('list', { name: 'Group 1 players' });
  await expect(court).toContainText('You');
  await expect(court).toContainText('5.00');
  await expect(region(returning, 'Waiting for the organizer')).toHaveCount(0);
  await expect(returning.getByRole('button', { name: /request from Dario/ })).toHaveCount(0);
  await expectOnlyAnnounced(returning, "You've joined the match.");
  await shot(returning, 'organizer-rejoined');

  // A new match cannot be given a range that excludes its organizer.
  await visit(organizer, '/matches/create');
  await organizer.getByLabel('Date', { exact: true }).fill(inDays(6));
  await organizer.getByLabel('Start time', { exact: true }).fill('19:00');
  await organizer.getByLabel(fields.venueName).fill(REFUSED);
  await organizer.getByLabel(fields.mapsUrl).fill('https://www.google.com/maps/search/Madrid');
  await organizer
    .getByLabel(fields.photo)
    .setInputFiles({ name: 'venue.png', mimeType: 'image/png', buffer: PHOTO });
  await expect(organizer.getByRole('button', { name: create.photo.remove })).toBeVisible({
    timeout: 30_000
  });
  const next = organizer.getByRole('button', { name: create.next, exact: true });
  await next.click();
  await organizer.getByRole('radio', { name: create.players.customRange }).click();
  await organizer.getByLabel(fields.minLevel).fill('3.5');
  await organizer.getByLabel(fields.maxLevel).fill('5');
  // The message waits until focus leaves the range.
  await organizer.getByLabel(fields.maxLevel).blur();
  const main = organizer.getByRole('main');
  await expect(main).toContainText('The range has to include your level, 2.5.');
  await expect(main).toContainText(create.errors.levelExcludesOrganizer);
  await shot(organizer, 'create-level-excludes-organizer');
  await next.click();
  await next.click();
  await organizer.getByRole('button', { name: create.publish, exact: true }).click();
  await expect(main).toContainText(create.errors.invalidInput);
  await expect(organizer).toHaveURL(/\/matches\/create/);
  await visit(organizer, '/matches/my');
  await expect(organizer.getByRole('main')).toContainText(FRIENDLY);
  await expect(organizer.getByRole('main')).not.toContainText(REFUSED);
});
