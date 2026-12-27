import type { Route } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, region, rows, visit } from '../helpers';

test('279/280: answered elsewhere never shows approved; other open items', async ({
  actor,
  shot
}) => {
  // Session B signs in first, so the saved video is session A's.
  const sessionB = await actor(account('s02-organizer'));
  const sessionA = await actor(account('s02-organizer'));
  await visit(sessionA, '/notifications');
  const needsYou = region(sessionA, 'Needs you');
  const request = rows(needsYou).filter({ hasText: 'Bruno Leal wants a place' });
  const result = rows(needsYou).filter({ hasText: 'Result needs your review' });
  const invitation = rows(needsYou).filter({ hasText: 'You received a community invitation' });
  await expect(request).toBeVisible();
  await expect(rows(needsYou)).toHaveCount(3);

  await expect(result.getByRole('link', { name: 'Review result' })).toBeVisible();
  // The row link and its one action: nothing else to press.
  await expect(result.getByRole('link')).toHaveCount(2);
  await expect(result.getByRole('button')).toHaveCount(0);
  await expect(invitation.getByRole('link', { name: 'View invitation' })).toBeVisible();
  await shot(sessionA, 'inbox-open-items');

  // The list re-reads every few seconds. Hold those reads, so the row is still on screen when the
  // stale Approve is tapped.
  const held: Route[] = [];
  let holding = true;
  await sessionA.route('**/_serverFn/**', async (route) => {
    if (holding && route.request().method() === 'GET') held.push(route);
    else await route.fallback();
  });

  await visit(sessionB, '/notifications');
  const requestInB = rows(region(sessionB, 'Needs you')).filter({
    hasText: 'Bruno Leal wants a place'
  });
  // B gives the other answer: approving again what was already approved is accepted as a repeat.
  await requestInB.getByRole('button', { name: 'Decline' }).click();
  await sessionB.getByRole('button', { name: 'Decline request' }).click();
  await expect(requestInB).toHaveCount(0);

  await expect(request).toBeVisible();
  const approve = request.getByRole('button', { name: 'Approve' });
  const posted = sessionA.waitForRequest((sent) => sent.method() === 'POST');
  await approve.click();
  await posted;
  holding = false;
  await Promise.all(held.splice(0).map((route) => route.fallback()));

  const answered = sessionA
    .getByRole('alert')
    .filter({ hasText: 'This request was already answered.' });
  await expect(answered).toBeVisible();
  await expect(answered).toHaveCount(1);
  await expect(request).toHaveCount(0);
  await expect(sessionA.getByText(/Request approved/)).toHaveCount(0);
  await expect(rows(sessionA).filter({ hasText: 'Bruno Leal asked for a place' })).toContainText(
    'Declined'
  );
  await shot(sessionA, 'inbox-already-answered');

  await invitation.getByRole('link', { name: 'View invitation' }).click();
  await expect(sessionA).toHaveURL(/\/notifications\/[0-9a-f-]{36}$/);
  await expect(sessionA.getByRole('heading', { name: 'Lantern Padel Circle' })).toBeVisible();
  await shot(sessionA, 'invitation');
  await sessionA.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(sessionA.getByText('Your community membership is active.')).toBeVisible();

  await visit(sessionA, '/notifications');
  await expect(rows(region(sessionA, 'Needs you'))).toHaveCount(1);
  await expect(result).toBeVisible();
  await expect(invitation).toHaveCount(0);
  await shot(sessionA, 'inbox-after-invitation');
});
