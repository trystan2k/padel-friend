import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, copy, expectNoOverflow, openDetail, rows, stubPushApis, visit } from '../helpers';

const RAW_KEY =
  /\b(notifications|notificationPreferences|push|pwa|matches|matchRegistration|levelReview)\.[a-zA-Z_]+/;

async function expectTranslated(page: Page, name: string) {
  const main = page.getByRole('main');
  expect(await main.innerText(), `${name}: raw key`).not.toMatch(RAW_KEY);
  await expectNoOverflow(page, name);
}

for (const [locale, name] of [
  ['es', 's09-es'],
  ['pt-BR', 's09-pt']
] as const) {
  test(`277: copy in ${locale} with long names, no overflow`, async ({ actor, shot }) => {
    const t = copy(locale);
    const player = await actor(account(name), { locale });
    await visit(player, '/notifications');
    await expect(player.locator('html')).toHaveAttribute('lang', locale);
    await expect(
      player.getByRole('heading', { level: 1, name: t.notifications.title })
    ).toBeVisible();
    await expect(
      rows(player).filter({ hasText: 'Polideportivo Universitario Nuestra Senora' })
    ).toBeVisible();
    await expectTranslated(player, 'inbox');
    await shot(player, `inbox-${locale}`);

    await openDetail(
      player,
      rows(player).filter({ hasText: t.notifications.kinds.result_confirmed })
    );
    await expect(
      player.getByRole('table', { name: t.notifications.result.scoreboard.table })
    ).toContainText('Leopoldo Magalhaes Sobrinho');
    await expectTranslated(player, 'result');
    await shot(player, `result-${locale}`);

    await visit(player, '/notifications/preferences');
    await expect(
      player.getByRole('heading', { level: 1, name: t.notificationPreferences.title })
    ).toBeVisible();
    await expect(player.getByRole('switch')).toHaveCount(7);
    await expectTranslated(player, 'settings');
    await shot(player, `settings-${locale}`);

    // As in scenario 07, stubbed browser APIs and push config: a browser that was never asked.
    const push = await stubPushApis(player);
    await visit(player, '/notifications/push');
    await expect.poll(push.configReads, 'stubbed push config reads').toBeGreaterThan(0);
    await expect(player.getByRole('heading', { name: t.push.setup.title })).toBeVisible();
    const turnOn = player.getByRole('button', { name: t.push.setup.turnOn });
    await expect(turnOn).toBeEnabled();
    // The device check has ended, so this is the screen's settled state.
    await expect(turnOn).not.toHaveAttribute('aria-busy', 'true');
    await expectTranslated(player, 'push setup');
    await shot(player, `push-setup-${locale}`);
    await player.unrouteAll({ behavior: 'ignoreErrors' });
  });
}
