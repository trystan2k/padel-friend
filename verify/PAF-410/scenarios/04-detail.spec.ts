import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, openMatch, region, visit } from '../helpers';

const FILLING = 'Hawthorn Filling Court';
const QUEUE = 'Hawthorn Queue Court';

const place = (page: Page) => region(page, 'Your place in this match');
const roster = (page: Page) => region(page, 'Match roster');
const heading = (page: Page, name: string) =>
  roster(page).getByRole('heading', { name, exact: true });

async function open(page: Page, venue: string) {
  await visit(page, '/matches/my');
  await openMatch(page, venue);
}

test('04: match detail follows the same rule', async ({ actor, shot }) => {
  const waiting = await actor(account('s04-waiting'));
  await open(waiting, FILLING);
  await expect(place(waiting)).toContainText('Joined · Group filling');
  await expect(heading(waiting, 'Group 2 · filling').first()).toBeVisible();
  await expect(waiting.getByRole('main')).not.toContainText('Reserve #');
  await shot(waiting, 'detail-filling');

  const queued = await actor(account('s04-queued'));
  await open(queued, QUEUE);
  await expect(place(queued)).toContainText('Joined · Reserve #1');
  await expect(heading(queued, 'Reserve queue').first()).toBeVisible();
  await expect(queued.getByRole('main')).not.toContainText('Group filling');
  await shot(queued, 'detail-queue');

  const organizer = await actor(account('s04-organizer'));
  await open(organizer, FILLING);
  await expect(heading(organizer, 'Group 2 · filling').first()).toBeVisible();
  await expect(roster(organizer).first()).toContainText('Joel Amorim');
  await expect(organizer.getByRole('main')).not.toContainText('Reserve #');
  await expect(organizer.getByRole('main')).not.toContainText('Reserve queue');
  await shot(organizer, 'organizer-filling');
  await open(organizer, QUEUE);
  await expect(heading(organizer, 'Reserve queue').first()).toBeVisible();
  await expect(roster(organizer).first()).toContainText('Sofia Rangel');
  await expect(organizer.getByRole('main')).not.toContainText('· filling');
  await shot(organizer, 'organizer-queue');
});
