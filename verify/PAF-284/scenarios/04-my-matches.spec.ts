import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, pills, region, venues, visit } from '../helpers';

test('289: my matches order and card states', async ({ actor, shot }) => {
  const player = await actor(account('s04-player'));
  await visit(player, '/matches/my');

  const reply = region(player, 'Needs your reply');
  await expect(venues(reply)).toHaveText(['Willow Changed Court', 'Willow Invite Court']);
  const next = region(player, 'Next match');
  await expect(venues(next)).toHaveText(['Willow Next Court']);
  // Reply, then next match, then the days; every match once.
  await expect(venues(player)).toHaveText([
    'Willow Changed Court',
    'Willow Invite Court',
    'Willow Next Court',
    'Willow Cancelled Court',
    'Willow Second Court',
    'Willow Own Court',
    'Willow Reserve Court'
  ]);
  const headings = player.getByRole('main').getByRole('heading', { level: 2 });
  await expect(headings).toHaveCount(6);
  await expect(headings.nth(0)).toHaveText('Needs your reply');
  await expect(headings.nth(1)).toHaveText('Next match');
  await expect(headings.nth(2)).toHaveText(/^Tomorrow, /);

  const changed = card(player, 'Willow Changed Court');
  await expect(pills(changed)).toHaveText(['Reconfirm', 'Friendly']);
  await expect(changed.getByRole('button')).toHaveCount(0);
  await expect(changed.getByRole('link')).toHaveCount(2);
  await expect(
    changed.getByRole('link', { name: 'Check changes to Willow Changed Court' })
  ).toHaveText('Check changes');

  const invite = card(player, 'Willow Invite Court');
  await expect(pills(invite)).toHaveText(['Bruno Teles invited you', 'Friendly']);
  await expect(invite.getByRole('button')).toHaveText(['Decline', 'Accept']);

  const nextCard = card(next, 'Willow Next Court');
  await expect(pills(nextCard)).toHaveText(["You're in", 'Friendly']);
  await expect(nextCard).toContainText('Court 3, by the entrance');
  await expect(nextCard).toContainText('Group 1');
  await expect(nextCard).toContainText('4/4 playing');

  const cancelled = card(player, 'Willow Cancelled Court');
  await expect(pills(cancelled)).toHaveText(['Cancelled', 'Friendly']);
  await expect(cancelled.getByRole('button')).toHaveCount(0);
  await expect(pills(card(player, 'Willow Second Court'))).toHaveText(["You're in", 'Friendly']);
  await expect(pills(card(player, 'Willow Own Court'))).toHaveText([
    "You're in",
    'Organizer',
    'Friendly'
  ]);
  const reserve = card(player, 'Willow Reserve Court');
  await expect(pills(reserve)).toHaveText(['Reserve #1', 'Friendly']);
  await shot(player, 'my-matches');

  // Reserve place and group equal Match detail.
  await reserve.getByRole('link', { name: 'Willow Reserve Court' }).click();
  // The list shows the same words, so wait for the detail page before reading them.
  await expect(player).toHaveURL(/\/matches\/[0-9a-f-]{36}$/);
  await expect(player.getByRole('main')).toContainText('Joined · Reserve #1');
  await shot(player, 'detail-reserve');
  await visit(player, '/matches/my');
  await nextCard.getByRole('link', { name: 'Willow Next Court' }).click();
  await expect(player).toHaveURL(/\/matches\/[0-9a-f-]{36}$/);
  await expect(player.getByRole('main')).toContainText('Joined · Playing · Group 1');
  await shot(player, 'detail-next');

  const organizer = await actor(account('s04-organizer'));
  await visit(organizer, '/matches/my');
  await expect(pills(card(organizer, 'Willow Next Court'))).toHaveText([
    "You're in",
    'Organizer',
    'Friendly'
  ]);
});
