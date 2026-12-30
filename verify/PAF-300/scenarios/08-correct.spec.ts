import { test } from '../../../e2e/verify-fixture';
import {
  account,
  approve,
  button,
  enterSet,
  expect,
  h1,
  link,
  main,
  matchPath,
  setFields,
  text,
  visit
} from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('08: dispute, then the admin enters the right score', async ({ actor, shot }) => {
  const organizer = await actor(account('s08-organizer'));
  const path = await matchPath(organizer, 'Hazel Correct Court');
  await visit(organizer, path);
  await expect(h1(organizer)).toHaveText('Result disputed');
  await expect(link(organizer, 'Correct result')).toBeVisible();
  await expect(link(organizer, 'Settle dispute')).toHaveCount(0);
  await shot(organizer, 'lxZZe');

  const admin = await actor(account('s08-admin'));
  await visit(admin, path);
  await expect(link(admin, 'Settle dispute')).toHaveCount(1);
  await shot(admin, 'xoPOj');
  await link(admin, 'Settle dispute').click();
  await expect(h1(admin)).toHaveText('Settle this result');
  await expect(text(admin, 'Players get 48 hours to check it')).toBeVisible();
  await expect(link(admin, 'Continue to score')).toBeVisible();
  await shot(admin, 'CWJkF');
  await link(admin, 'Continue to score').click();
  await expect(h1(admin)).toHaveText('Confirm who played');
  await button(admin, 'Continue').click();
  await expect(setFields(admin, 1).nth(0)).toHaveValue('6');
  await expect(setFields(admin, 1).nth(1)).toHaveValue('3');
  await enterSet(admin, 2, 7, 5);
  await shot(admin, 'lKv9B-correct');
  await button(admin, 'Review result').click();
  await expect(button(admin, 'Send corrected score')).toBeVisible();
  await expect(text(admin, /final/i)).toHaveCount(0);
  await shot(admin, 'review-correct');
  await button(admin, 'Send corrected score').click();
  await expect(h1(admin)).toHaveText('Result sent');

  const first = await actor(account('s08-partner'));
  await visit(first, path);
  await expect(h1(first)).toHaveText('Is this score right?');
  await expect(main(first)).toContainText('7');
  await expect(text(first, 'One yes from each pair confirms it.')).toBeVisible();
  await shot(first, 'sLXK7');
  await approve(first, path);
  await expect(h1(first)).toHaveText('You said yes');
  await shot(first, 'pSEXy');

  const second = await actor(account('s08-opp2'));
  await visit(second, path);
  await expect(main(second)).toContainText('7');
  await approve(second, path);
  await expect(h1(second)).toHaveText('Result confirmed');
  await shot(second, 'DsXAh');

  for (const name of ['s08-organizer-again', 's08-opp1']) {
    const page = name === 's08-opp1' ? await actor(account(name)) : organizer;
    await visit(page, path);
    await link(page, 'Match report').click();
    await expect(page.getByRole('row', { name: /7/ }).first()).toBeVisible();
  }
});
