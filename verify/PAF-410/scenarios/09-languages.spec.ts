import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import {
  RAW_KEY,
  account,
  card,
  copy,
  notice,
  openMatch,
  overflowAt,
  pills,
  region,
  visit,
  type Locale
} from '../helpers';

const FILLING = 'Sycamore Filling Court';
const QUEUE = 'Sycamore Queue Court';

async function expectTranslated(page: Page, locale: Locale, name: string) {
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  expect(await page.getByRole('main').innerText(), `${name}: raw key`).not.toMatch(RAW_KEY);
  expect(await overflowAt(page), `${name}: overflow`).toBeLessThanOrEqual(0);
}

for (const [locale, name, position] of [
  ['es', 's09-es', '1'],
  ['pt-BR', 's09-pt', '2']
] as const) {
  test(`09: filling group and queue in ${locale}`, async ({ actor, shot }) => {
    const t = copy(locale);
    const player = await actor(account(name), { locale });

    await visit(player, '/matches/my');
    const filling = card(player, FILLING);
    await expect(pills(filling).first()).toHaveText(t.matches.pills.groupFilling);
    await expect(filling.getByText(t.matches.detail.fillingNotice, { exact: true })).toBeVisible();
    const queue = card(player, QUEUE);
    const reservePill = t.matches.pills.reservePlace.replace('{{position}}', position);
    await expect(pills(queue).first()).toHaveText(reservePill);
    await expect(queue.getByText(t.matches.detail.reserveNotice, { exact: true })).toBeVisible();
    await expectTranslated(player, locale, 'list');
    await shot(player, `my-${locale}`);

    const details = [
      {
        venue: FILLING,
        key: 'filling',
        badge: t.matchRegistration.request.joinedFillingBadge,
        heading: t.matchRegistration.roster.fillingTitle.replace('{{group}}', '2')
      },
      {
        venue: QUEUE,
        key: 'queue',
        badge: t.matchRegistration.request.joinedReserveBadge.replace('{{position}}', position),
        heading: t.matchRegistration.roster.reserveTitle
      }
    ];
    for (const { venue, key, badge, heading } of details) {
      await visit(player, '/matches/my');
      await openMatch(player, venue);
      await expect(region(player, t.matchRegistration.place.title)).toContainText(badge);
      await expect(
        region(player, t.matchRegistration.aria.roster).getByRole('heading', {
          name: heading,
          exact: true
        })
      ).toBeVisible();
      await expectTranslated(player, locale, `${key} detail`);
      await shot(player, `detail-${key}-${locale}`);
    }

    await visit(player, '/notifications');
    const fillingRow = notice(player, t.notifications.kinds.match_registration_filling, FILLING);
    await expect(fillingRow).toContainText(t.notifications.row.groupFilling);
    const queueRow = notice(player, t.notifications.kinds.match_registration_reserve, QUEUE);
    await expect(queueRow).toContainText(
      t.notifications.row.reserveNumber.replace('{{position}}', position)
    );
    await expectTranslated(player, locale, 'inbox');
    await shot(player, `inbox-${locale}`);
  });
}
