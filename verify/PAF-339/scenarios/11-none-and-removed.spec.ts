import { expect, test } from '../../../e2e/verify-fixture';
import {
  account,
  button,
  choice,
  choices,
  communityPath,
  h1,
  link,
  openSwitcher,
  sheet,
  switcher,
  text,
  visit
} from '../helpers';

test('11: no community and removal', async ({ actor, shot }) => {
  const newcomer = await actor(account('s11-new'));
  await visit(newcomer, '/community');
  await expect(h1(newcomer)).toHaveText('Community');
  await expect(text(newcomer, 'Find your people')).toBeVisible();
  await expect(link(newcomer, 'Start one')).toBeVisible();
  await expect(link(newcomer, 'Find one')).toBeVisible();
  const suggestions = newcomer.getByRole('region', { name: 'You can join these now' });
  await expect(suggestions.getByRole('button', { name: 'Join Poplar Open' })).toBeVisible();
  await shot(newcomer, 'aEFil-none-yet');
  await suggestions.getByRole('button', { name: 'Join Poplar Open' }).click();
  await expect(newcomer).toHaveURL(/\/community\/[0-9a-f-]{36}$/);
  await expect(h1(newcomer)).toContainText('Poplar Open');

  // The member is removed while the switcher is open, so the row is still there to tap.
  const admin = await actor(account('s11-admin'));
  const rowan = await communityPath(admin, 'Rowan Court');
  await visit(admin, `${rowan}/admin/members`);
  await link(admin, /Karim Lopez/).first().click();
  await expect(admin).toHaveURL(new RegExp(`${rowan}/admin/members/[0-9a-f-]{36}$`));

  const removed = await actor(account('s11-removed'));
  await visit(removed, '/dashboard');
  await openSwitcher(removed, 'Poplar Court');
  await expect(choice(removed, 'Rowan Court')).toHaveAccessibleDescription('2 members');
  await removed.waitForLoadState('networkidle');

  await button(admin, /^Remove from community/).click();
  await button(admin, 'Confirm change').click();
  await expect(text(admin, 'Member removed.')).toBeVisible();

  await choice(removed, 'Rowan Court').click();
  await expect(sheet(removed).getByRole('alert')).toHaveText(
    /You're no longer a member of Rowan Court\. You're still in Poplar Court\.$/
  );
  await expect(choices(removed)).toHaveText([/Poplar Court/]);
  await shot(removed, 'removed-in-sheet');
  await removed.keyboard.press('Escape');
  await expect(switcher(removed, 'Poplar Court')).toBeVisible();

  await visit(removed, rowan);
  await expect(text(removed, 'You are not an active member of this community.')).toBeVisible();
  await expect(removed.getByRole('main')).not.toContainText('Rowan Court');
  await shot(removed, 'cd6KO-no-longer-a-member');
});
