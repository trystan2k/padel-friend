import { expect, test } from '../../../e2e/verify-fixture';
import {
  account,
  choice,
  h1,
  holdReads,
  link,
  openSwitcher,
  sheet,
  switcher,
  tabBar,
  text,
  visit
} from '../helpers';

test('02: switching', async ({ actor, shot }) => {
  const player = await actor(account('s02-player'));
  const announced = (name: string) =>
    expect(player.getByText(`Now showing ${name}`, { exact: true })).toBeAttached();
  const tab = (name: string) => tabBar(player).getByRole('link', { name, exact: true });
  const falconRank = link(player, 'Falcon Bay ranking: #3 of 3');
  const heronRank = link(player, 'Heron Bay ranking: #1 of 2');

  // Home.
  await visit(player, '/dashboard');
  await expect(text(player, 'Falcon Court')).toBeVisible();
  await expect(falconRank).toBeVisible();
  await openSwitcher(player, 'Falcon Bay');
  await shot(player, 'OdU52-two-communities');
  let reads = await holdReads(player);
  await choice(player, 'Heron Bay').click();
  await expect(sheet(player)).toHaveCount(0);
  await expect(switcher(player, 'Heron Bay')).toBeVisible();
  await expect(text(player, 'Falcon Court')).toHaveCount(0);
  await expect(falconRank).toHaveCount(0);
  await shot(player, 'DDFuf-switching-home');
  expect(reads.count(), 'reads on hold while the screen was checked').toBeGreaterThan(0);
  await expect(switcher(player, 'Heron Bay')).toBeVisible();
  await expect(text(player, /Falcon/)).toHaveCount(0);
  reads.release();
  await expect(text(player, 'Heron Court')).toBeVisible();
  await expect(heronRank).toBeVisible();
  await announced('Heron Bay');
  await expect(text(player, /Falcon/)).toHaveCount(0);
  await shot(player, 'tcgh1-home-switched');

  // The tab bar keeps the community.
  await tab('Matches').click();
  await expect(switcher(player, 'Heron Bay')).toBeVisible();
  await expect(text(player, 'Heron Court')).toBeVisible();
  await expect(text(player, 'Falcon Court')).toHaveCount(0);
  await tab('Community').click();
  await expect(h1(player)).toHaveAttribute('aria-label', 'Heron Bay');
  await expect(link(player, '1st of 2 by level')).toBeVisible();

  // Community.
  await openSwitcher(player, 'Heron Bay');
  reads = await holdReads(player);
  await choice(player, 'Falcon Bay').click();
  await expect(h1(player)).toHaveAttribute('aria-label', 'Falcon Bay');
  await expect(switcher(player, 'Falcon Bay')).toBeVisible();
  await expect(text(player, 'Heron Court')).toHaveCount(0);
  await expect(link(player, '1st of 2 by level')).toHaveCount(0);
  reads.release();
  await expect(text(player, 'Falcon Court')).toBeVisible();
  await expect(link(player, '3rd of 3 by level')).toBeVisible();
  await announced('Falcon Bay');

  // Matches.
  await tab('Matches').click();
  await expect(switcher(player, 'Falcon Bay')).toBeVisible();
  await expect(text(player, 'Falcon Court')).toBeVisible();
  await openSwitcher(player, 'Falcon Bay');
  reads = await holdReads(player);
  await choice(player, 'Heron Bay').click();
  await expect(switcher(player, 'Heron Bay')).toBeVisible();
  await expect(text(player, 'Falcon Court')).toHaveCount(0);
  reads.release();
  await expect(text(player, 'Heron Court')).toBeVisible();
  await announced('Heron Bay');

  await player.goBack();
  await expect(switcher(player, 'Falcon Bay')).toBeVisible();
  await expect(text(player, 'Falcon Court')).toBeVisible();
  await expect(text(player, 'Heron Court')).toHaveCount(0);
  await player.goForward();
  await expect(switcher(player, 'Heron Bay')).toBeVisible();
  await player.reload();
  await expect(switcher(player, 'Heron Bay')).toBeVisible();
  await expect(text(player, 'Heron Court')).toBeVisible();
  await expect(text(player, 'Falcon Court')).toHaveCount(0);
});
