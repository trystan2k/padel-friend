import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, chooseCommunity, region, visit } from '../helpers';

const OFFLINE = 'You are offline.';
const SAVED = 'Showing saved results; refresh when online.';

/** Every offline or saved-results message on the screen, wherever it is drawn. */
const messages = (page: Page) =>
  page.getByText(/offline|saved results/i).filter({ visible: true });

async function expectOnly(page: Page, text: string) {
  await expect(messages(page)).toHaveText([text]);
}
const expectNone = (page: Page) => expect(messages(page)).toHaveCount(0);

const tab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Matches', exact: true })
    .getByRole('link', { name, exact: true });

/** A request that gets no response while the browser still says it is online. */
const drop = (page: Page) => page.route('**/_serverFn/**', (route) => route.abort());
const restore = (page: Page) => page.unroute('**/_serverFn/**');

test('07: only one offline message', async ({ actor, shot, allowBrowserError }) => {
  // The failures this scenario causes: its own dropped and offline requests.
  allowBrowserError(/net::ERR_(FAILED|INTERNET_DISCONNECTED)/);
  const player = await actor(account('s07-player'));
  const offline = (value: boolean) => player.context().setOffline(value);

  // Available.
  await visit(player, '/matches');
  await expect(card(player, 'Linden First Court')).toBeVisible();
  await expectNone(player);
  await offline(true);
  await expectOnly(player, OFFLINE);
  await shot(player, 'available-offline');
  await offline(false);
  await expectNone(player);

  await drop(player);
  await player.getByRole('checkbox', { name: 'Competitive', exact: true }).click();
  await expectOnly(player, SAVED);
  await offline(true);
  await expectOnly(player, SAVED);
  await shot(player, 'available-stale');
  await restore(player);
  await offline(false);
  await expectNone(player);

  // My matches.
  await visit(player, '/matches/my');
  await expect(region(player, 'Next match')).toBeVisible();
  await offline(true);
  await expectOnly(player, OFFLINE);
  await shot(player, 'my-offline');
  await chooseCommunity(player, 'Linden Padel');
  await expectOnly(player, SAVED);
  await shot(player, 'my-stale');
  await offline(false);
  await expectNone(player);

  // Past: its saved notice stays after reconnecting, until "Retry" (finding F4).
  await visit(player, '/matches/past');
  // The history names the partner, not the venue.
  await expect(player.getByRole('main')).toContainText('Won with Marco Aleixo');
  await offline(true);
  await expectOnly(player, OFFLINE);
  await shot(player, 'past-offline');
  await chooseCommunity(player, 'Linden Padel');
  await expectOnly(player, SAVED);
  await shot(player, 'past-stale');
  await offline(false);
  await player.getByRole('button', { name: 'Retry', exact: true }).click();
  await expectNone(player);

  // A tab opened while offline. Each tab was opened once before, so its code is there.
  await visit(player, '/matches');
  for (const name of ['My matches', 'Past', 'Available']) {
    await tab(player, name).click();
    await expect(tab(player, name)).toHaveAttribute('aria-current', 'page');
  }
  await expectNone(player);
  await offline(true);
  await expectOnly(player, OFFLINE);
  for (const name of ['My matches', 'Past', 'Available']) {
    await tab(player, name).click();
    await expect(tab(player, name)).toHaveAttribute('aria-current', 'page');
    await expect(messages(player)).toHaveCount(1);
  }
  await offline(false);
  const retry = player.getByRole('button', { name: 'Retry', exact: true });
  if (await retry.isVisible()) await retry.click();
  await expectNone(player);
});
