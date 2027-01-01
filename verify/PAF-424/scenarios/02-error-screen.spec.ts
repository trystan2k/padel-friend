import { expect, test } from '../../../e2e/verify-fixture';
import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { copy, failReads, INTERCEPTED, type Locale } from '../helpers';

const cases: Array<[Locale, string]> = [
  ['en', 'preview.player2@example.com'],
  ['es', 'preview.player3@example.com'],
  ['pt-BR', 'preview.player4@example.com']
];

for (const [locale, email] of cases) {
  test(`AC3: a failed load shows the screen with retry (${locale})`, async ({
    actor,
    shot,
    allowBrowserError
  }) => {
    INTERCEPTED.forEach(allowBrowserError);
    // The router logs the error of the guard these scenarios make fail.
    allowBrowserError(/^console: Error: OPERATION_FAILED/);
    const t = copy(locale);
    const player = await actor(email, { locale });
    await player.goto('/');
    await waitForHydratedPage(player);

    const recover = await failReads(player);
    await player.getByRole('link', { name: t.publicHomepage.actions.dashboard }).click();
    const title = player.getByRole('heading', { level: 1, name: t.loadError.title });
    await expect(title).toBeVisible();
    await expect(player.getByText(t.loadError.body)).toBeVisible();
    await expect(player.getByText('Something went wrong')).toHaveCount(0);
    await shot(player, 'AkVpC-load-failed');

    const retry = player.getByRole('button', { name: t.loadError.retry });
    await retry.click();
    await expect(retry).toHaveAttribute('aria-busy', 'true');
    await expect(retry).not.toHaveAttribute('aria-busy', 'true');
    await expect(title).toBeVisible();

    await recover();
    await retry.click();
    await expect(title).toHaveCount(0);
    await expect(player).toHaveURL(/\/dashboard$/);
    await expect(player.getByRole('button', { name: t.accessibility.retry })).toHaveCount(0);
    await shot(player, 'dashboard-after-retry');
  });
}
