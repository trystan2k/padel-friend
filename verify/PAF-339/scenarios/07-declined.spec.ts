import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, communityPath, h1, link, main, step, text, visit } from '../helpers';

test('07: declined, withdrawn, instant', async ({ actor, shot }) => {
  const admin = await actor(account('s07-admin'));
  const members = await communityPath(admin, 'Quarry Members');
  const guests = await communityPath(admin, 'Quarry Guests');

  const asker = await actor(account('s07-asker'));
  await visit(asker, `${members}/join`);
  await expect(h1(asker)).toHaveText("You're almost in");
  await expect(text(asker, 'Your request')).toBeVisible();
  await expect(step(asker, 'Request sent', 'done')).toBeVisible();
  await expect(text(asker, "Open once you're approved")).toBeVisible();
  await shot(asker, 'CvUHz-request-waiting');

  await visit(admin, `${members}/admin/requests`);
  const request = admin.getByTestId('community-request-card');
  // The player who left is not waiting any more.
  await expect(request).toHaveCount(1);
  await expect(request).toContainText('Quim Torres');
  await request.getByRole('button', { name: 'Deny request' }).click();
  await expect(text(admin, 'Request denied.')).toBeVisible();

  await visit(asker, `${members}/join`);
  await expect(h1(asker)).toHaveText("Your request wasn't approved");
  await expect(
    text(
      asker,
      'The admins of Quarry Members declined it. Your other communities stay as they are.'
    )
  ).toBeVisible();
  const suggestions = asker.getByRole('region', { name: 'You can join these now' });
  const open = suggestions.getByRole('group', { name: 'Quarry Open', exact: true });
  await expect(open).toContainText('Madrid · 1 member');
  await shot(asker, 'ah9u1-declined');
  await open.getByRole('button', { name: 'Join Quarry Open' }).click();
  await expect(open).toContainText('Joined');
  await expect(open).toContainText('Madrid · 2 members');
  await expect(h1(asker)).toHaveText("Your request wasn't approved");

  const leaver = await actor(account('s07-leaver'));
  await visit(leaver, `${members}/join`);
  await expect(h1(leaver)).toHaveText('This invitation has expired');
  await expect(main(leaver)).not.toContainText(/wasn't approved|declined|Quarry Members/);

  // An instant private community: no admin step, and straight in.
  await visit(leaver, `${guests}/join`);
  await expect(h1(leaver)).toHaveText('Paula wants you in Quarry Guests');
  await expect(text(leaver, 'Matches and ranking open up')).toBeVisible();
  await expect(text(leaver, 'An admin lets you in')).toHaveCount(0);
  await shot(leaver, 'rdczF-joins-right-away');
  await button(leaver, 'Accept invitation').click();
  await expect(h1(leaver)).toHaveText('Welcome to Quarry Guests');
  await expect(link(leaver, 'Go to Quarry Guests')).toBeVisible();
  await expect(button(leaver, 'Accept invitation')).toHaveCount(0);
});
