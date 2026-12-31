import type { Page } from '@playwright/test';
import { test } from '../../../e2e/verify-fixture';
import {
  account,
  button,
  enterSet,
  expect,
  h1,
  link,
  main,
  sheet,
  text,
  visit
} from '../helpers';

/** History rows do not name the venue: open each confirmed match until one does. */
async function playedMatch(page: Page, venue: string) {
  await visit(page, '/matches/past');
  const rows = page.locator('main a[href*="/groups/"]');
  await expect(rows.first()).toBeVisible();
  const paths = await rows.evaluateAll((links) =>
    links.map((row) => row.getAttribute('href')!.split('/groups/')[0]!)
  );
  for (const path of paths) {
    await visit(page, path);
    if ((await main(page).innerText()).includes(venue)) return path;
  }
  throw new Error('No confirmed match at ' + venue);
}

async function resolve(admin: Page, address: string, option: RegExp) {
  await visit(admin, address);
  await button(admin, 'Resolve result').click();
  await sheet(admin).getByRole('radio', { name: option }).click();
  await sheet(admin).getByLabel('Justification').fill('Checked with both pairs');
  await sheet(admin).getByRole('button', { name: 'Record decision' }).click();
  await expect(sheet(admin)).toBeHidden();
}

/** Waits for the result repair job, which applies one correction a minute. */
async function applied(page: Page, path: string, shown: () => Promise<boolean>) {
  await expect
    .poll(
      async () => {
        await visit(page, path);
        return shown();
      },
      { timeout: 420_000, intervals: [15_000] }
    )
    .toBe(true);
}

test('10: an accepted correction is applied; a disputed one replaced and voided', async ({
  actor,
  shot
}) => {
  test.setTimeout(1_500_000);
  const p3 = await actor(account('s10-p3'));
  const apply = await playedMatch(p3, 'Juniper Apply Court');
  const replace = await playedMatch(p3, 'Juniper Replace Court');
  const voiding = await playedMatch(p3, 'Juniper Void Court');
  const admin = await actor(account('s10-admin'));

  await visit(p3, apply);
  await link(p3, 'Match report').click();
  await link(p3, /Request a correction/).click();
  await p3.getByRole('radio', { name: 'Score' }).click();
  await p3.getByLabel('What should the score say?').fill('We won both sets');
  await button(p3, 'Request correction').click();
  await expect(h1(p3)).toHaveText('Request sent');
  const address = `${new URL(p3.url()).pathname}`;

  await visit(admin, address);
  await link(admin, 'Enter corrected result').click();
  await button(admin, 'Continue').click();
  await enterSet(admin, 1, 3, 6);
  await enterSet(admin, 2, 4, 6);
  await button(admin, 'Review result').click();
  await button(admin, 'Send corrected score').click();
  // Stored before the players are asked to check it.
  await expect(admin).not.toHaveURL(/\/record/);
  await expect(text(admin, 'Corrected result in review').first()).toBeVisible();

  const p1 = await actor(account('s10-p1'));
  await visit(p1, address);
  await button(p1, 'Approve correction').click();
  await expect(h1(p1)).toHaveText('You said yes');
  await visit(p3, address);
  await button(p3, 'Approve correction').click();
  await expect(h1(p3)).toHaveText(/The new result is being applied|Correction applied/);
  // Best effort: the job may have applied it already.
  await shot(p3, 'zLhL4');
  // Waits for the result repair job. The open page re-reads by itself; a reload would offer a new
  // request instead.
  await expect(text(p3, 'Correction applied')).toBeVisible({ timeout: 420_000 });
  await shot(p3, 'w0xOLB');
  await visit(p3, apply);
  await link(p3, 'Match report').click();
  await expect(h1(p3)).toHaveText('You won 2–0');
  await expect(text(p3, 'Corrected result')).toBeVisible();
  await shot(p3, 'BcpYH-corrected');

  await visit(admin, replace);
  await link(admin, 'Open correction').click();
  const replaceAddress = new URL(admin.url()).pathname;
  await resolve(admin, replaceAddress, /Accept the corrected result/);
  await applied(p3, replace, async () => (await link(p3, 'Open correction').count()) === 0);
  await link(p3, 'Match report').click();
  await expect(h1(p3)).toHaveText('You won 2–0');
  await expect(text(p3, 'Corrected result')).toBeVisible();

  await visit(admin, voiding);
  await link(admin, 'Open correction').click();
  const voidAddress = new URL(admin.url()).pathname;
  await resolve(admin, voidAddress, /Void result/);
  await applied(p3, voiding, async () => (await main(p3).innerText()).includes('Result voided'));
  await expect(text(p3, 'Confirmed')).toHaveCount(0);
  await expect(link(p3, 'Match report')).toHaveCount(0);
  const group = /results\/([0-9a-f-]+)\/correction/.exec(voidAddress)![1]!;
  await visit(p3, `${voiding}/groups/${group}`);
  await expect(h1(p3)).toHaveText('Result voided');
  await expect(text(p3, /You won|You lost|Your level/)).toHaveCount(0);
  await shot(p3, 'ZW4NG');
});
