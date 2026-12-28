import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, chooseCommunity, copy, expectNoOverflow, venues, visit } from '../helpers';

const RAW_KEY = /\b(matches|matchRegistration|statistics|home)\.[a-zA-Z_]+/;
const LONG = {
  invited: 'Polideportivo Universitario Nuestra Senora de la Almudena',
  past: 'Complejo Deportivo Municipal Los Alamos del Rio Grande'
};

async function expectTranslated(page: Page, name: string) {
  expect(await page.getByRole('main').innerText(), `${name}: raw key`).not.toMatch(RAW_KEY);
  // Section, day and month headings and card times start with a capital.
  const dated = page.getByRole('main').locator('h2, article time');
  for (const text of await dated.allInnerTexts())
    expect(text, `${name}: capital`).toMatch(/^[\p{Lu}\d]/u);
  await expectNoOverflow(page, name);
}

for (const [locale, name] of [
  ['es', 's10-es'],
  ['pt-BR', 's10-pt']
] as const) {
  test(`284: copy in ${locale} with long names, no overflow`, async ({ actor, shot }) => {
    const t = copy(locale);
    const player = await actor(account(name), { locale });
    await visit(player, '/matches');
    await expect(player.locator('html')).toHaveAttribute('lang', locale);
    await chooseCommunity(player, 'Sycamore Racket Association of the North', t.matches.switcherLabel);
    await expect(
      player.getByRole('heading', { level: 1, name: t.matches.title })
    ).toBeVisible();
    await expect(venues(player).filter({ hasText: LONG.invited })).toBeVisible();
    // The switcher changes before the list does: wait for the re-read to finish.
    await card(player, 'Quayside Public Court').waitFor({ state: 'hidden' });
    await player.locator('main [aria-busy="true"]').waitFor({ state: 'detached' });
    await expectTranslated(player, 'available');
    await shot(player, `available-${locale}`);

    await player.getByRole('checkbox', { name: t.matches.type.friendly, exact: true }).click();
    await expect(
      player.getByRole('heading', { name: t.matches.empty.filtered.friendly })
    ).toBeVisible();
    await expectTranslated(player, 'empty');
    await shot(player, `empty-${locale}`);

    await visit(player, '/matches/my');
    await expect(player.getByRole('region', { name: t.matches.reply.title })).toContainText(
      LONG.invited
    );
    await expectTranslated(player, 'my');
    await shot(player, `my-${locale}`);

    await visit(player, '/matches/past');
    await expect(player.getByRole('main')).toContainText(t.statistics.history.myStatistics);
    await expect(player.getByRole('main').getByRole('list').getByRole('link')).toHaveCount(1);
    await expectTranslated(player, 'past');
    await shot(player, `past-${locale}`);
  });
}
