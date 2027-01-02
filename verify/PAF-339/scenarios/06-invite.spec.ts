import { returnToPage } from '../../../e2e/auth-helpers';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, communityPath, h1, link, main, region, step, switcher, text, visit } from '../helpers';

test('06: invite, wait, approve', async ({ actor, shot }) => {
  const admin = await actor(account('s06-admin'));
  const base = await communityPath(admin, 'Granite Hall');
  await visit(admin, `${base}/admin/members`);
  await button(admin, 'Issue invitation').click();
  const dialog = admin.getByRole('dialog', { name: 'Invite people' });
  await dialog.getByRole('searchbox').fill('Tomas');
  await dialog.getByRole('radio', { name: 'Tomas Rubio' }).click();
  await dialog.getByRole('button', { name: 'Issue invitation' }).click();
  await expect(dialog.getByText('Invitation sent to Tomas Rubio')).toBeVisible();
  await expect(
    dialog.getByText('They got a notification. The invitation lasts seven days.')
  ).toBeVisible();
  await expect(dialog).not.toContainText(/[0-9a-f]{24}|token|code/i);
  expect(await dialog.locator('input, textarea').evaluateAll((fields) =>
    fields.map((field) => (field as HTMLInputElement).value).join(' ')
  )).not.toMatch(/[0-9a-f]{24}(?![0-9a-f-])/);
  await shot(admin, 'invitation-sent');

  const player = await actor(account('s06-player'));
  const accept = button(player, 'Accept invitation');
  await visit(player, '/notifications');
  await link(player, 'View invitation').click();
  await expect(player).toHaveURL(/\/notifications\/[0-9a-f-]{36}$/);
  const notification = player.url();
  await expect(h1(player)).toHaveText('Sofia wants you in Granite Hall');
  await expect(text(player, 'Private')).toBeVisible();
  await expect(text(player, '3 members')).toBeVisible();
  await expect(text(player, 'An admin lets you in')).toBeVisible();
  await expect(text(player, 'Matches and ranking open up')).toBeVisible();
  await shot(player, 'iyZrO-invitation');

  await button(player, 'Not now').click();
  await expect(player).toHaveURL(/\/notifications$/);
  await visit(player, notification);
  await expect(h1(player)).toHaveText('Sofia wants you in Granite Hall');
  await accept.click();
  await expect(h1(player)).toHaveText("You're almost in");
  await expect(step(player, 'Invitation accepted', 'done')).toBeVisible();
  await expect(step(player, 'Waiting for an admin', 'current step')).toBeVisible();
  await expect(text(player, "Private until you're approved")).toBeVisible();
  await expect(accept).toHaveCount(0);
  await shot(player, 'MrHkt-waiting');

  // Opened again, from the notifications and by its own address.
  await visit(player, '/notifications');
  await player.getByRole('link', { name: /You received a community invitation|invitation/i }).first().click();
  await expect(h1(player)).toHaveText("You're almost in");
  await expect(accept).toHaveCount(0);
  await visit(player, `${base}/join`);
  await expect(h1(player)).toHaveText("You're almost in");
  await expect(accept).toHaveCount(0);

  await visit(admin, `${base}/admin/requests`);
  const request = admin.getByTestId('community-request-card').filter({ hasText: 'Tomas Rubio' });
  await request.getByRole('button', { name: 'Approve request' }).click();
  await expect(text(admin, 'Request approved.')).toBeVisible();

  // The same page, when the player comes back to it.
  await returnToPage(player);
  await expect(h1(player)).toHaveText('Welcome to Granite Hall');
  const places = region(player, 'Places at your level');
  await expect(places.getByRole('link')).toHaveCount(2);
  await expect(places).toContainText('Granite Court');
  await expect(places).toContainText('Granite Annex');
  await expect(main(player)).not.toContainText("You're almost in");
  await shot(player, 'yhbXD-you-are-in');

  await link(player, 'Stay in Home Circle').click();
  await expect(player).toHaveURL(/\/dashboard/);
  await expect(switcher(player, 'Home Circle')).toBeVisible();
  await player.goBack();
  await expect(h1(player)).toHaveText('Welcome to Granite Hall');
  await link(player, 'Go to Granite Hall').click();
  await expect(player).toHaveURL(new RegExp(`${base}$`));
  await expect(h1(player)).toHaveAttribute('aria-label', 'Granite Hall');
});
