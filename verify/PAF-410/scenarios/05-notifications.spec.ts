import type { Page } from '@playwright/test';
import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, notice, openMatch, region, visit } from '../helpers';

const FILLING = 'Cedar Filling Court';
const QUEUE = 'Cedar Queue Court';
const REQUEST = 'Cedar Request Court';

/** Opens the detail page of an inbox row; the row itself links to the match. */
async function openNotice(page: Page, title: string, venue: string) {
  const id = await notice(page, title, venue).getAttribute('data-notification-id');
  await visit(page, `/notifications/${id}`);
}

test('05: notifications, and the promise to notify', async ({ actor, shot }) => {
  const waiting: Page[] = [];
  for (const name of ['s05-wanda', 's05-walter', 's05-wilma']) {
    const page = await actor(account(name));
    await visit(page, '/notifications');
    const row = notice(page, 'Your group is filling', FILLING);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Group filling');
    waiting.push(page);
  }
  const wanda = waiting[0]!;
  await shot(wanda, 'inbox-filling');
  await openNotice(wanda, 'Your group is filling', FILLING);
  await expect(
    wanda.getByRole('heading', { name: 'Your group is filling', exact: true })
  ).toBeVisible();
  await expect(
    wanda.getByText("We'll notify you when your group is complete.", { exact: true })
  ).toBeVisible();
  await shot(wanda, 'notice-filling');

  const queued = await actor(account('s05-queued'));
  await visit(queued, '/notifications');
  const queueRow = notice(queued, 'You joined the reserve list', QUEUE);
  await expect(queueRow).toContainText('Reserve #1');
  await shot(queued, 'inbox-queue');
  await openNotice(queued, 'You joined the reserve list', QUEUE);
  await expect(queued.getByText(`You’re #1 in the reserve queue for ${QUEUE}.`)).toBeVisible();

  const organizer = await actor(account('s05-organizer'));
  await visit(organizer, '/notifications');
  await organizer.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(organizer.locator('[data-announcement="answer"]')).toHaveText(
    "Request approved. Renata Lobo's group is filling."
  );

  const requester = await actor(account('s05-requester'));
  await visit(requester, '/notifications');
  const approved = notice(requester, 'Request approved', REQUEST);
  await expect(approved).toContainText('Group filling');
  await openNotice(requester, 'Request approved', REQUEST);
  await expect(
    requester.getByText(
      new RegExp(`^Your group is filling in ${REQUEST}\\. Approved at .+\\.$`)
    )
  ).toBeVisible();

  const fourth = await actor(account('s05-fourth'));
  await visit(fourth, '/matches');
  await expect(card(fourth, FILLING)).toBeVisible();
  await openMatch(fourth, FILLING);
  await fourth.getByRole('button', { name: 'Join match', exact: true }).click();
  await expect(region(fourth, 'Your place in this match')).toContainText(
    'Joined · Playing · Group 2'
  );

  for (const page of waiting) {
    await visit(page, '/notifications');
    await expect(notice(page, 'You moved up to playing', FILLING)).toHaveCount(1);
    await expect(notice(page, 'Your quartet is complete', FILLING)).toHaveCount(1);
  }
  await shot(wanda, 'inbox-promoted');

  // Push setup: its example notifications are drawn until the device check answers. Web Push is
  // off on the preview and service workers are blocked here, so the answer is held back.
  await wanda.route('**/_serverFn/**', () => {});
  await wanda.goto('/notifications/push');
  await waitForHydratedPage(wanda);
  const preview = region(wanda, 'Example push notifications');
  await expect(preview).toContainText('You moved up to playing');
  await expect(preview).not.toContainText('A place opened for you');
  await shot(wanda, 'push-setup');
  await wanda.unrouteAll({ behavior: 'ignoreErrors' });
});
