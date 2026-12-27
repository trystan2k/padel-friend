import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, region, visit } from '../helpers';

test('282: settings save at once', async ({ actor, shot, allowBrowserError }) => {
  // The one failure this scenario causes: the blocked save.
  allowBrowserError(/console: Failed to load resource: net::ERR_FAILED/);
  const player = await actor(account('s06-player'));
  await visit(player, '/notifications/preferences');
  const main = player.getByRole('main');
  const setting = (name: string) => player.getByRole('switch', { name, exact: true });
  const needsYou = region(player, 'Needs you');
  const goodToKnow = region(player, 'Good to know');
  await expect(main.getByRole('switch')).toHaveCount(7);
  await expect(needsYou.getByRole('switch')).toHaveCount(2);
  await expect(goodToKnow.getByRole('switch')).toHaveCount(4);
  await expect(main.getByRole('button', { name: /save/i })).toHaveCount(0);
  // The stored choices.
  await expect(setting('Community news')).not.toBeChecked();
  await expect(setting('Level & ranking')).not.toBeChecked();
  await expect(setting('Match updates')).toBeChecked();
  await shot(player, 'settings');

  await setting('Community news').click();
  await setting('Match updates').click();
  await expect(player.getByText('Saved', { exact: true })).toHaveCount(1);
  await player.reload();
  await waitForHydratedPage(player);
  await expect(setting('Community news')).toBeChecked();
  await expect(setting('Match updates')).not.toBeChecked();

  await player.route('**/_serverFn/**', async (route) => {
    if (route.request().method() === 'POST') await route.abort();
    else await route.fallback();
  });
  await setting('Place requests').click();
  await expect(
    main.getByRole('alert').filter({
      hasText: 'Could not save. The switch shows your last saved choice.'
    })
  ).toBeVisible();
  await expect(setting('Place requests')).toBeChecked();
  // Beside the switch that failed: with push off, the device row has its own retry.
  await expect(needsYou.getByRole('button', { name: 'Try again' })).toBeVisible();
  await shot(player, 'save-failed');
  await player.unroute('**/_serverFn/**');

  await player.context().setOffline(true);
  await expect(
    player.getByText('You are offline. Reconnect to change your settings.')
  ).toBeVisible();
  const switches = main.getByRole('switch');
  await expect(switches).toHaveCount(7);
  for (let index = 0; index < 7; index += 1) await expect(switches.nth(index)).toBeDisabled();
  await shot(player, 'offline');
  await player.context().setOffline(false);
  await expect(setting('Community news')).toBeEnabled();

  // Headed Chromium decides by itself when to offer an install, so the offer is raised here.
  await player.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {},
      userChoice: Promise.resolve({ outcome: 'dismissed' })
    });
    window.dispatchEvent(offer);
  });
  const install = region(player, 'Install Padel Friend');
  await expect(install).toBeVisible();
  await expect(install.getByRole('button', { name: 'Install app' })).toBeVisible();
  await shot(player, 'install-offer');
});
