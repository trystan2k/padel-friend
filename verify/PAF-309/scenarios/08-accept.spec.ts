import { test } from '../../../e2e/verify-fixture';
import { account, actionBar, button, expect, main, matchPath, text, visit } from '../helpers';

test('08: invitation and accept', async ({ actor, shot }) => {
  const organizer = await actor(account('s08-organizer'));
  const completing = await matchPath(organizer, 'Pearl Completing Club');
  const filling = await matchPath(organizer, 'Pearl Filling Club');
  const approval = await matchPath(organizer, 'Pearl Approval Club');
  const invitee = await actor(account('s08-invitee'));

  await visit(invitee, completing);
  await expect(text(invitee, 'Invited')).toBeVisible();
  await expect(text(invitee, 'Pedro invited you')).toBeVisible();
  await expect(text(invitee, 'You fill the last place')).toBeVisible();
  await expect(text(invitee, /^With you, the group averages \d\.\d+$/)).toBeVisible();
  await expect(actionBar(invitee)).toContainText('No place is held until you accept.');
  await shot(invitee, 'Fyhbv-invited');
  await button(invitee, 'Accept invitation').click();
  await expect(text(invitee, "You're in")).toBeVisible();
  await expect(invitee.locator('#match-invitation-status').getByText("You accepted Pedro's invitation")).toBeVisible();
  await expect(text(invitee, 'Your place is confirmed')).toBeVisible();
  await expect(text(invitee, /^Your group averages \d\.\d+$/)).toBeVisible();
  await shot(invitee, 'c27ucrt-accepted');

  await visit(invitee, filling);
  await expect(text(invitee, 'Pedro invited you')).toBeVisible();
  await button(invitee, 'Accept invitation').click();
  await expect(text(invitee, 'Needs 2 more')).toBeVisible();
  await expect(invitee.locator('#match-invitation-status').getByText("You accepted Pedro's invitation")).toBeVisible();
  await expect(text(invitee, '2 more players and the group is set')).toBeVisible();
  await expect(main(invitee)).not.toContainText(/confirmed|you're in/i);
  await shot(invitee, 'CUYgo-filling');

  await visit(invitee, approval);
  await expect(text(invitee, /^If approved, you take one of the places left$/)).toBeVisible();
  await button(invitee, 'Accept invitation').click();
  await expect(invitee.locator('#match-registration-heading')).toHaveText(
    'You accepted, now the organizer decides'
  );
  await expect(text(invitee, 'Waiting')).toBeVisible();
  await expect(main(invitee)).not.toContainText(/confirmed|you're in/i);
  await shot(invitee, 'accepted-waiting');
});
