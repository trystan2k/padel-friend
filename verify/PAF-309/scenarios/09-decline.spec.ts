import { test } from '../../../e2e/verify-fixture';
import {
  account,
  actionBar,
  button,
  expect,
  link,
  matchPath,
  text,
  visit
} from '../helpers';

test('09: decline, expired, full, invite only', async ({ actor, shot }) => {
  const organizer = await actor(account('s09-organizer'));
  const open = await matchPath(organizer, 'Onyx Open Club');
  const closedTo = await matchPath(organizer, 'Onyx Private Club');
  const full = await matchPath(organizer, 'Onyx Full Club');
  const expired = await matchPath(organizer, 'Onyx Expired Club');

  const invitee = await actor(account('s09-invitee'));
  await visit(invitee, open);
  await expect(actionBar(invitee)).not.toContainText('final');
  await button(invitee, 'Decline').click();
  await expect(invitee.locator('#match-invitation-status')).toHaveText(
    'You declined the invitation'
  );
  await expect(text(invitee, /^You can still join before /)).toBeVisible();
  await expect(text(invitee, 'Declined')).toBeVisible();
  await expect(actionBar(invitee)).toContainText('Changed your mind? The place is still free.');
  await shot(invitee, 'c37x0cg-declined');
  await button(invitee, 'Join match').click();
  await expect(button(invitee, 'Join match')).toHaveCount(0);
  await expect(button(invitee, 'Leave match')).toBeVisible();
  await expect(invitee.locator('#match-invitation-status')).toHaveCount(0);
  await shot(invitee, 'joined-after-decline');

  await visit(invitee, closedTo);
  await expect(actionBar(invitee)).toContainText(
    'No place is held until you accept. A decline is final here.'
  );
  await shot(invitee, 'TbvKp-invite-only');
  await button(invitee, 'Decline').click();
  await expect(invitee.locator('#match-invitation-status')).toHaveText(
    'You declined the invitation'
  );
  await expect(button(invitee, 'Join match')).toHaveCount(0);
  await expect(text(invitee, /^You can still join/)).toHaveCount(0);
  await shot(invitee, 'invite-only-declined');

  const second = await actor(account('s09-second'));
  await visit(second, full);
  await expect(text(second, 'The match is full for now')).toBeVisible();
  await expect(actionBar(second)).toContainText(/You can accept if a place opens before .+\./);
  await expect(button(second, 'Accept invitation')).toHaveCount(0);
  await expect(actionBar(second).getByRole('button')).toHaveText(['Decline']);
  await shot(second, 'UyDkz-full');

  await visit(second, expired);
  await expect(second.locator('#match-invitation-status')).toHaveText('Your invitation expired');
  await expect(text(second, 'Registration closed before you answered')).toBeVisible();
  await expect(text(second, 'Closed')).toBeVisible();
  await expect(link(second, 'Find another match')).toBeVisible();
  await expect(second.getByRole('button', { name: /Accept|Decline|Join/ })).toHaveCount(0);
  await shot(second, 'c4aviyi-expired');
});
