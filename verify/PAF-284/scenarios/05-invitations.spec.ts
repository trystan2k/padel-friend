import type { Page } from '@playwright/test';
import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { watchBrowserErrors } from '../../../e2e/browser-error-gate';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, pills, region, venues, visit } from '../helpers';

const venueLink = (page: Page, venue: string) =>
  card(page, venue).getByRole('link', { name: venue });
const answer = (page: Page, venue: string, response: 'Accept' | 'Decline') =>
  page.getByRole('button', { name: `${response} invitation to ${venue}` }).click();

test('289/286: invitations are answered in the list', async ({ actor, shot }) => {
  const invitee = await actor(account('s05-invitee'));
  // A second session of the same account, as on another device.
  const context = await invitee
    .context()
    .browser()!
    .newContext({ storageState: await invitee.context().storageState() });
  const other = await context.newPage();
  const otherErrors = watchBrowserErrors(other);
  await other.goto('/matches/my');
  await waitForHydratedPage(other);

  await visit(invitee, '/matches/my');
  const reply = region(invitee, 'Needs your reply');
  await expect(venues(reply)).toHaveText([
    'Birch Open Court',
    'Birch Busy Court',
    'Birch Gated Court',
    'Birch Decline Court',
    'Birch Elsewhere Court'
  ]);
  await shot(invitee, 'invitations');

  const said = (text: string) =>
    invitee.getByRole('status').getByText(text, { exact: true });

  // A free place: confirmed at once.
  await answer(invitee, 'Birch Open Court', 'Accept');
  await expect(said("You're in")).toBeVisible();
  const next = region(invitee, 'Next match');
  await expect(venues(next)).toHaveText(['Birch Open Court']);
  await expect(venueLink(invitee, 'Birch Busy Court')).toBeFocused();
  await shot(invitee, 'accepted-playing');

  // A full group: the reserve list.
  await answer(invitee, 'Birch Busy Court', 'Accept');
  await expect(said("You're on the reserve list, place 1")).toBeVisible();
  await expect(venues(reply)).not.toContainText(['Birch Busy Court']);
  await expect(pills(card(invitee, 'Birch Busy Court'))).toContainText(['Reserve #1']);
  await expect(venueLink(invitee, 'Birch Gated Court')).toBeFocused();
  await shot(invitee, 'accepted-reserve');

  // Outside the level range: the organizer decides.
  await answer(invitee, 'Birch Gated Court', 'Accept');
  await expect(said('Sent to the organizer')).toBeVisible();
  const gated = card(invitee, 'Birch Gated Court');
  await expect(venues(reply)).toHaveText(['Birch Decline Court', 'Birch Elsewhere Court']);
  await expect(pills(gated)).toContainText(['Approval']);
  await expect(gated.getByRole('button')).toHaveCount(0);
  await expect(venueLink(invitee, 'Birch Decline Court')).toBeFocused();
  await shot(invitee, 'sent-to-organizer');

  await answer(invitee, 'Birch Decline Court', 'Decline');
  await expect(said('Invitation declined')).toBeVisible();
  await expect(card(invitee, 'Birch Decline Court')).toHaveCount(0);
  await expect(venueLink(invitee, 'Birch Elsewhere Court')).toBeFocused();

  // Answered in the other session first.
  await answer(other, 'Birch Elsewhere Court', 'Decline');
  await expect(other.getByRole('status').filter({ hasText: 'Invitation declined' })).toBeVisible();
  await answer(invitee, 'Birch Elsewhere Court', 'Accept');
  await expect(said('This invitation was already answered. Refresh to see its state.')).toBeVisible();
  await expect(card(invitee, 'Birch Elsewhere Court')).toHaveCount(0);
  await expect(reply).toHaveCount(0);
  await expect(invitee.getByRole('heading', { level: 1, name: 'Matches' })).toBeFocused();
  await shot(invitee, 'answered-elsewhere');

  expect(otherErrors(), 'Unexpected browser errors in the second session').toEqual([]);
  await context.close();
});
