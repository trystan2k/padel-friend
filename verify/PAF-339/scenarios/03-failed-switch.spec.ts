import { expect, test } from '../../../e2e/verify-fixture';
import {
  account,
  choice,
  holdReads,
  openSwitcher,
  sheet,
  switcher,
  tabBar,
  text,
  visit
} from '../helpers';

test('03: failed switch', async ({ actor, shot, allowBrowserError }) => {
  // The reads this scenario blocks on purpose.
  allowBrowserError(/net::ERR_(FAILED|INTERNET_DISCONNECTED)/);
  const player = await actor(account('s03-player'));
  await visit(player, '/dashboard');
  await expect(text(player, 'Kestrel Court')).toBeVisible();
  const before = player.url();

  // The next read of a community fails.
  await openSwitcher(player, 'Kestrel Club');
  let reads = await holdReads(player, (url) => url.includes('community_id'));
  await choice(player, 'Osprey Club').click();
  await expect(switcher(player, 'Osprey Club')).toBeVisible();
  await expect.poll(reads.count).toBeGreaterThan(0);
  reads.abort();
  await expect(sheet(player).getByRole('alert')).toHaveText(
    /Couldn't open Osprey Club\. You're still in Kestrel Club\. Tap it to try again\.$/
  );
  await expect(choice(player, 'Osprey Club')).toBeFocused();
  await expect(choice(player, 'Kestrel Club')).toHaveAttribute('aria-current', 'true');
  await expect(text(player, 'Kestrel Court')).toBeVisible();
  await expect(text(player, 'Osprey Court')).toHaveCount(0);
  expect(player.url()).toBe(before);
  await shot(player, 'KjqMC-failed');

  await choice(player, 'Osprey Club').click();
  await expect(sheet(player)).toHaveCount(0);
  await expect(text(player, 'Osprey Court')).toBeVisible();
  await expect(switcher(player, 'Osprey Club')).toBeVisible();
  const osprey = new URL(player.url()).searchParams.get('community')!;
  expect(osprey).toMatch(/^[0-9a-f-]{36}$/);

  // Offline.
  await openSwitcher(player, 'Osprey Club');
  await expect(choice(player, 'Kestrel Club')).toHaveAccessibleDescription('2 members');
  await player.context().setOffline(true);
  await choice(player, 'Kestrel Club').click();
  await expect(sheet(player).getByRole('alert')).toHaveText(
    /You're offline, so Kestrel Club couldn't open\. You're still in Osprey Club\. Reconnect and tap it to try again\.$/
  );
  await expect(choice(player, 'Kestrel Club')).toBeFocused();
  await expect(text(player, 'Osprey Court')).toBeVisible();
  await shot(player, 'offline');
  await player.context().setOffline(false);
  await choice(player, 'Kestrel Club').click();
  await expect(sheet(player)).toHaveCount(0);
  await expect(text(player, 'Kestrel Court')).toBeVisible();
  await expect(switcher(player, 'Kestrel Club')).toBeVisible();

  // The player has left the page when the switch fails: the next page says so.
  await openSwitcher(player, 'Kestrel Club');
  reads = await holdReads(player, (url) => url.includes(osprey));
  await choice(player, 'Osprey Club').click();
  await expect.poll(reads.count).toBeGreaterThan(0);
  await tabBar(player).getByRole('link', { name: 'Matches', exact: true }).click();
  await expect(player).toHaveURL(/\/matches/);
  await expect(switcher(player, 'Kestrel Club')).toBeVisible();
  await expect(text(player, 'Kestrel Court')).toBeVisible();
  reads.abort();
  await expect(player.getByRole('alert').filter({ hasText: 'Osprey Club' })).toHaveText(
    /Couldn't open Osprey Club\.$/
  );
  await expect(sheet(player)).toHaveCount(0);
  await expect(switcher(player, 'Kestrel Club')).toBeVisible();
  await shot(player, 'PHVO3-failed-after-leaving');
});
