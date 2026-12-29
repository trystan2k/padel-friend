import type { Page } from '@playwright/test';
import { test } from '../../../e2e/verify-fixture';
import { account, actionBar, expect, expectFindAnother, matchPath, region, visit } from '../helpers';

const RECORD = 'Hazel Record Court';

const noBar = async (page: Page) => {
  await expect(page.getByRole('heading', { level: 1 })).toContainText(RECORD);
  await expect(actionBar(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Record result' })).toHaveCount(0);
};

test('07: started match and what happens next', async ({ actor, shot }) => {
  const organizer = await actor(account('s07-organizer'));
  const played = await matchPath(organizer, RECORD);
  const waited = await matchPath(organizer, 'Hazel Reserve Court');

  const player = await actor(account('s07-player'));
  await visit(player, played);
  await noBar(player);

  await visit(organizer, played);
  await expect(actionBar(organizer)).toContainText("Players and details can't change now.");
  await shot(organizer, 'iXRPp-started');
  await actionBar(organizer).getByRole('link', { name: 'Record result', exact: true }).click();
  await organizer.getByRole('button', { name: 'Confirm teams', exact: true }).click();
  for (const [index, [a, b]] of [
    [6, 3],
    [6, 4]
  ].entries()) {
    const number = index + 1;
    if (index) await organizer.getByRole('button', { name: /Add set/ }).click();
    const set = organizer.getByRole('group', { name: `Set ${number}`, exact: true });
    await set.getByRole('textbox', { name: 'Team A', exact: true }).fill(String(a));
    await set.getByRole('textbox', { name: 'Team B', exact: true }).fill(String(b));
    await set.getByRole('textbox', { name: 'Team B', exact: true }).blur();
    await set.getByRole('button', { name: `Set ${number} completion` }).click();
  }
  // Played two hours ago, in the match's zone: after the start on both targets.
  const playedAt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    dateStyle: 'short',
    timeStyle: 'short'
  })
    .format(Date.now() - 2 * 3_600_000)
    .replace(' ', 'T');
  const playedInput = organizer.getByLabel('Played on (Europe/Madrid)');
  await playedInput.fill(playedAt);
  await playedInput.blur();
  await organizer.getByRole('button', { name: 'Review', exact: true }).click();
  await organizer.getByRole('button', { name: 'Submit result', exact: true }).click();
  await expect(organizer.getByText('Pending · not confirmed', { exact: true })).toBeVisible();

  await visit(organizer, played);
  await expect(organizer.getByRole('article', { name: 'Group 1' })).toContainText('6');
  await expect(organizer.getByRole('main')).toContainText('Team A');
  await shot(organizer, 'result-recorded');

  await visit(player, played);
  const approve = player.getByRole('button', { name: 'Approve', exact: true });
  await expect(approve).toBeEnabled();
  await shot(player, 'result-to-approve');

  const reserve = await actor(account('s07-reserve'));
  await visit(reserve, waited);
  await expect(region(reserve, "You didn't get to play")).toBeVisible();
  await expectFindAnother(reserve);
  await expect(reserve.getByRole('link', { name: 'Record result' })).toHaveCount(0);
  await shot(reserve, 'iXRPp-reserve');
});
