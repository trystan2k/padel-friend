import { expect, test } from '../../../e2e/verify-fixture';
import { account, matchPath, region, rows, visit } from '../helpers';

test('279/280: an organizer answers requests in the list', async ({ actor, shot }) => {
  const organizer = await actor(account('s01-organizer'));
  await visit(organizer, '/notifications');

  const needsYou = region(organizer, 'Needs you');
  const nadia = rows(needsYou).filter({ hasText: 'Nadia Costa wants a place' });
  const rui = rows(needsYou).filter({ hasText: 'Rui Prado wants a place' });
  await expect(rows(needsYou)).toHaveCount(2);
  await expect(nadia).toBeVisible();
  await expect(rui).toBeVisible();
  // Both requests are older than the first page of the feed.
  await expect(organizer.getByRole('button', { name: 'Load more' })).toBeVisible();
  await shot(organizer, 'inbox-needs-you');

  await nadia.getByRole('button', { name: 'Approve' }).click();
  await expect(
    organizer.getByText('Request approved. Nadia Costa is on the reserve list.', { exact: true })
  ).toHaveCount(1);
  await expect(nadia).toHaveCount(0);
  await expect(rows(needsYou)).toHaveCount(1);

  const decline = rui.getByRole('button', { name: 'Decline' });
  await decline.click();
  const sheet = organizer.getByRole('dialog', { name: 'Decline Rui?' });
  await expect(sheet).toBeVisible();
  await shot(organizer, 'decline-sheet');
  await sheet.getByRole('button', { name: 'Keep request' }).click();
  await expect(sheet).toBeHidden();
  await expect(decline).toBeFocused();
  await expect(rui).toBeVisible();

  await decline.click();
  await sheet.getByRole('button', { name: 'Decline request' }).click();
  await expect(sheet).toBeHidden();
  await expect(organizer.getByText('Request declined.', { exact: true })).toHaveCount(1);
  await expect(rui).toHaveCount(0);
  await expect(needsYou).toHaveCount(0);

  await organizer.getByRole('button', { name: 'Load more' }).click();
  await expect(organizer.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  const ids = await rows(organizer).evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('data-notification-id'))
  );
  // 26 published matches and the two requests.
  expect(ids).toHaveLength(28);
  expect(new Set(ids).size, 'a notice appears twice').toBe(ids.length);
  await expect(rows(organizer).filter({ hasText: 'Nadia Costa asked for a place' })).toContainText(
    'Approved'
  );
  await expect(rows(organizer).filter({ hasText: 'Rui Prado asked for a place' })).toContainText(
    'Declined'
  );
  // The two answered requests are read, so only the published matches are unread.
  const unread = rows(organizer).filter({
    has: organizer.getByText('Unread', { exact: true })
  });
  await expect(unread).toHaveCount(26);
  await shot(organizer, 'inbox-answered');

  await visit(organizer, '/dashboard');
  await expect(
    organizer.getByRole('link', {
      name: 'Notifications · 26 unread notifications',
      exact: true
    })
  ).toBeVisible();
  await shot(organizer, 'home-bell');

  await visit(organizer, matchPath(1));
  await expect(organizer.getByRole('main')).toContainText('Nadia Costa');
  await expect(organizer.getByRole('main')).not.toContainText('Rui Prado');
  await shot(organizer, 'roster');
});
