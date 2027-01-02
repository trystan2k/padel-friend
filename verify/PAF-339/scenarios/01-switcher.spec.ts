import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import {
  account,
  choice,
  choices,
  h1,
  link,
  openSwitcher,
  sheet,
  switcher,
  switchTo,
  tabBar,
  visit
} from '../helpers';

/** What every switcher of this player holds, whatever page it is on. */
async function content(page: Page) {
  await expect(choice(page, 'Aspen Padel')).toHaveAccessibleDescription(
    /^3 members · Admin\s+3 to review$/
  );
  await expect(choice(page, 'Juniper Club')).toHaveAccessibleDescription('4 members');
  await expect(
    sheet(page).getByRole('heading', { level: 3, name: 'Not in yet' })
  ).toBeVisible();
  await expect(link(page, 'Larch House')).toHaveAccessibleDescription(
    /^Pablo invited you\s+Invited$/
  );
  await expect(link(page, 'Maple Courts')).toHaveAccessibleDescription(
    /^Asked today\s+Requested$/
  );
}

test('01: switcher content', async ({ actor, shot }) => {
  const player = await actor(account('s01-player'));
  await visit(player, '/dashboard');
  const trigger = switcher(player, 'Aspen Padel');

  // Keyboard.
  await trigger.focus();
  await player.keyboard.press('Enter');
  await expect(sheet(player)).toBeVisible();
  await player.keyboard.press('Escape');
  await expect(sheet(player)).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await openSwitcher(player, 'Aspen Padel');
  await expect(choices(player)).toHaveText([/Aspen Padel/, /Juniper Club/]);
  await expect(choice(player, 'Aspen Padel')).toHaveAttribute('aria-current', 'true');
  await content(player);
  await shot(player, 'A8FSXv-home');

  // An invitation and a request open their page; the community on screen stays.
  await link(player, 'Larch House').click();
  await expect(player).toHaveURL(/\/community\/[0-9a-f-]{36}\/join$/);
  await expect(h1(player)).toHaveText('Pablo wants you in Larch House');
  await player.goBack();
  await expect(trigger).toBeVisible();
  await openSwitcher(player, 'Aspen Padel');
  await link(player, 'Maple Courts').click();
  await expect(player).toHaveURL(/\/community\/[0-9a-f-]{36}\/join$/);
  await expect(h1(player)).toHaveText("You're almost in");
  await player.goBack();
  await expect(trigger).toBeVisible();

  // Matches: all communities at once, as the first row.
  await tabBar(player).getByRole('link', { name: 'Matches', exact: true }).click();
  await openSwitcher(player, 'All communities');
  await expect(choices(player)).toHaveText([/All communities/, /Aspen Padel/, /Juniper Club/]);
  await expect(choice(player, 'All communities')).toHaveAttribute('aria-current', 'true');
  await content(player);
  await shot(player, 'Cf8qE-matches');
  await player.keyboard.press('Escape');
  await expect(sheet(player)).toHaveCount(0);

  await tabBar(player).getByRole('link', { name: 'Community', exact: true }).click();
  await expect(h1(player)).toHaveAttribute('aria-label', 'Aspen Padel');
  await openSwitcher(player, 'Aspen Padel');
  await expect(choices(player)).toHaveText([/Aspen Padel/, /Juniper Club/]);
  await content(player);
  await shot(player, 'A8FSXv-community');
  await player.keyboard.press('Escape');
  await expect(sheet(player)).toHaveCount(0);

  // The community on screen comes first, not the first name.
  await switchTo(player, 'Aspen Padel', 'Juniper Club');
  await openSwitcher(player, 'Juniper Club');
  await expect(choices(player)).toHaveText([/Juniper Club/, /Aspen Padel/]);
  await expect(choice(player, 'Juniper Club')).toHaveAttribute('aria-current', 'true');
});
