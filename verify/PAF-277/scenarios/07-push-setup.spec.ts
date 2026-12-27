import type { Page } from '@playwright/test';
import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, stubPushApis, stubRefusedRegistration, visit, type PushMode } from '../helpers';

const requests = (page: Page) =>
  page.evaluate(() => Reflect.get(window, '__push').permissionRequests as number);

/** Loads `path` with the stubbed browser in a fresh state of `mode`. */
async function enter(page: Page, mode: PushMode, path: string) {
  await page.evaluate((value) => {
    localStorage.setItem('verifyPushMode', value);
    localStorage.removeItem('verifyPermission');
  }, mode);
  await visit(page, path);
}

test('283: every push status has a next step', async ({ actor, shot }) => {
  const player = await actor(account('s07-player'));
  const push = await stubPushApis(player);
  await stubRefusedRegistration(player);
  const heading = (name: string) => player.getByRole('heading', { name, exact: true });
  const device = player.getByRole('switch', { name: 'Push on this device' });
  const openSetup = async () => {
    await expect(device).toBeEnabled();
    await expect(device).not.toBeChecked();
    await device.click();
    await expect(player).toHaveURL(/\/notifications\/push$/);
  };

  // Never asked: nothing prompts, and "Not now" asks nothing.
  await enter(player, 'ask', '/notifications/preferences');
  await openSetup();
  await expect(heading('Know when a place opens')).toBeVisible();
  await expect(player.getByRole('button', { name: 'Turn on' })).toBeEnabled();
  expect(await requests(player)).toBe(0);
  await shot(player, 'never-asked');
  await player.getByRole('link', { name: 'Not now' }).click();
  await expect(player).toHaveURL(/\/notifications\/preferences$/);
  expect(await requests(player)).toBe(0);

  // Blocked, then allowed in the browser and checked again.
  await enter(player, 'blocked', '/notifications/preferences');
  await openSetup();
  await expect(heading('Your browser is blocking push')).toBeVisible();
  await expect(player.getByRole('listitem')).toHaveCount(3);
  await shot(player, 'blocked');
  await player.evaluate(() => {
    localStorage.setItem('verifyPushMode', 'ask');
    Reflect.get(window, '__push').permission = 'granted';
  });
  await player.getByRole('button', { name: 'Check again' }).click();
  await expect(player).toHaveURL(/\/notifications\/preferences$/);
  await expect(device).toBeChecked();
  await expect(player.getByText('Push is on for this device.', { exact: true })).toHaveCount(1);
  expect(await requests(player)).toBe(0);
  await shot(player, 'turned-on');

  // iPhone outside the installed app.
  await enter(player, 'ios', '/notifications/preferences');
  await openSetup();
  await expect(heading('Add Padel Friend to your Home Screen')).toBeVisible();
  await expect(player.getByRole('listitem')).toHaveCount(3);
  await expect(player.getByRole('link', { name: 'Back to settings' }).last()).toBeVisible();
  await shot(player, 'install-first');

  // The subscription fails: the only prompt comes from "Turn on".
  await enter(player, 'fail', '/notifications/push');
  await expect(heading('Know when a place opens')).toBeVisible();
  expect(await requests(player)).toBe(0);
  await player.getByRole('button', { name: 'Turn on' }).click();
  await expect(heading("Push couldn't be turned on")).toBeVisible();
  expect(await requests(player)).toBe(1);
  await expect(player.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(player.getByRole('link', { name: 'Not now' })).toBeVisible();
  await shot(player, 'could-not-turn-on');

  // A browser without push.
  await enter(player, 'unsupported', '/notifications/push');
  await expect(heading("Push isn't available here")).toBeVisible();
  await expect(player.getByRole('link', { name: 'Back to settings' }).last()).toBeVisible();
  await waitForHydratedPage(player);
  await shot(player, 'not-available');
  expect(push.configReads(), 'stubbed push config reads').toBeGreaterThan(0);
  await player.unrouteAll({ behavior: 'ignoreErrors' });
});
