import { test } from '../../../e2e/verify-fixture';
import { account, button, cardHeading, expect, h1, link, sheet, text, visit } from '../helpers';
import { waitForHydratedPage } from '../../../e2e/auth-helpers';

const REQUESTS = /\/matches\/[0-9a-f-]{36}\/requests$/;

test('10: notifications lead to the page', async ({ actor, shot }) => {
  const organizer = await actor(account('s10-organizer'));
  await visit(organizer, '/notifications');
  const rows = organizer.locator('[data-notification-id]').filter({ hasText: 'Topaz Court' });
  const mariana = rows.filter({ hasText: 'Mariana Costa' });
  const rafa = rows.filter({ hasText: 'Rafa Gomez' });
  await expect(mariana).toBeVisible();
  await expect(rafa).toBeVisible();
  await shot(organizer, 'inbox');
  const id = await mariana.getAttribute('data-notification-id');

  // The row itself opens the page; Back returns to the list.
  await mariana.getByRole('link').first().click();
  await expect(organizer).toHaveURL(REQUESTS);
  await waitForHydratedPage(organizer);
  await expect(h1(organizer)).toHaveText('2 requests for 2 places');
  await organizer.goBack();
  await expect(organizer).toHaveURL(/\/notifications$/);

  // The notification page, which a push opens.
  await visit(organizer, `/notifications/${id}`);
  const open = link(organizer, 'Place requests');
  await expect(open).toBeVisible();
  await shot(organizer, 'notification-page');
  await open.click();
  await expect(organizer).toHaveURL(REQUESTS);
  await waitForHydratedPage(organizer);
  await expect(cardHeading(organizer, 'Mariana Costa')).toBeVisible();
  await organizer.goBack();
  await expect(organizer).toHaveURL(new RegExp(`/notifications/${id}$`));

  await visit(organizer, '/notifications');
  await mariana.getByRole('button', { name: 'Approve' }).click();
  await expect(text(organizer, /Mariana Costa/).filter({ hasText: /approved|is/i })).not.toHaveCount(
    0
  );
  await expect(mariana.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  const decline = rafa.getByRole('button', { name: 'Decline' });
  await decline.click();
  await expect(organizer.getByRole('dialog', { name: 'Decline Rafa?' })).toBeVisible();
  await expect(sheet(organizer)).toContainText('Rafa gets a notification, without a reason.');
  await shot(organizer, 'wB4gm-inbox-decline');
  await sheet(organizer).getByRole('button', { name: 'Decline request', exact: true }).click();
  await expect(sheet(organizer)).toBeHidden();
  await expect(decline).toHaveCount(0);

  const path = await (async () => {
    await visit(organizer, '/matches/my');
    return link(organizer, 'Topaz Court').first().getAttribute('href');
  })();
  await visit(organizer, `${path}/requests`);
  await expect(cardHeading(organizer, 'Mariana is in')).toBeVisible();
  await expect(cardHeading(organizer, 'Rafa was declined')).toBeVisible();
});
