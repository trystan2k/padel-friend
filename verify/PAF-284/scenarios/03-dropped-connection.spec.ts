import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, chooseCommunity, venues, visit } from '../helpers';

const BOTH = ['Moss Court', 'Fern Court'];
const STALE = 'Showing saved results; refresh when online.';

/** A request that gets no response while the browser still says it is online. */
const drop = (page: Page) => page.route('**/_serverFn/**', (route) => route.abort());

async function expectKept(page: Page, list = BOTH) {
  await expect(venues(page)).toHaveText(list);
  await expect(page.getByRole('heading', { level: 1, name: 'Matches' })).toBeVisible();
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
}

test('288: a dropped connection keeps the list', async ({ actor, shot, allowBrowserError }) => {
  // The failures this scenario causes: its own dropped and offline requests.
  allowBrowserError(/net::ERR_(FAILED|INTERNET_DISCONNECTED)/);
  const member = await actor(account('s03-member'));
  const competitive = member.getByRole('checkbox', { name: 'Competitive', exact: true });
  const retry = member.getByRole('button', { name: 'Retry' });

  // Available, offline: the chip stays as it was and the list explains why.
  await visit(member, '/matches');
  // All communities: other scenarios' public matches are listed too.
  await expect(card(member, 'Moss Court')).toBeVisible();
  await expect(card(member, 'Fern Court')).toBeVisible();
  const all = await venues(member).allInnerTexts();
  await member.context().setOffline(true);
  await competitive.click();
  await expect(member.getByText('You are offline.', { exact: true })).toBeVisible();
  await expect(competitive).not.toBeChecked();
  await expectKept(member, all);
  await shot(member, 'available-offline');
  // Still so after a while: nothing arrived late.
  await expect(competitive).not.toBeChecked();
  await expectKept(member, all);
  expect(new URL(member.url()).search).toBe('');
  await member.context().setOffline(false);

  // Available, dropped request: "Retry" loads the choice.
  await visit(member, '/matches');
  await drop(member);
  await competitive.click();
  await expect(member.getByRole('alert').filter({ hasText: STALE })).toBeVisible();
  await expectKept(member, all);
  await shot(member, 'available-dropped');
  await member.unroute('**/_serverFn/**');
  await retry.click();
  await expect(card(member, 'Moss Court')).toHaveCount(0);
  await expect(card(member, 'Fern Court')).toBeVisible();
  await expect(competitive).toBeChecked();
  await expect(member.getByText(STALE)).toHaveCount(0);

  // My matches, offline community switch: the old list stays with an explanation.
  await visit(member, '/matches/my');
  await expect(venues(member)).toHaveText(BOTH);
  await member.context().setOffline(true);
  await chooseCommunity(member, 'Fern Padel');
  await expect(member.getByRole('alert').filter({ hasText: STALE })).toBeVisible();
  await expect(retry).toBeVisible();
  await expectKept(member);
  await shot(member, 'my-offline');
  // Reconnecting re-reads on its own.
  await member.context().setOffline(false);
  await expect(venues(member)).toHaveText(['Fern Court']);

  // My matches, dropped request: "Retry" loads the choice.
  await visit(member, '/matches/my');
  await expect(venues(member)).toHaveText(BOTH);
  await drop(member);
  await chooseCommunity(member, 'Fern Padel');
  await expect(member.getByRole('alert').filter({ hasText: STALE })).toBeVisible();
  await expectKept(member);
  await member.unroute('**/_serverFn/**');
  await retry.click();
  await expect(venues(member)).toHaveText(['Fern Court']);
  await expect(member.getByText(STALE)).toHaveCount(0);
});
