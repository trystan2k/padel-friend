import type { Route } from '@playwright/test';
import { test } from '../../../e2e/verify-fixture';
import {
  account,
  button,
  enterSet,
  expect,
  h1,
  link,
  main,
  matchPath,
  recordToReview,
  send,
  text,
  visit
} from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('05: score changed while reading, a second send, a double tap', async ({ actor, shot }) => {
  const opponent = await actor(account('s05-opp1'));
  const changed = await matchPath(opponent, 'Elm Changed Court');
  const race = await matchPath(opponent, 'Elm Race Court');
  const admin = await actor(account('s05-admin'));

  await visit(opponent, changed);
  await expect(h1(opponent)).toHaveText('Is this score right?');
  // Hold the opponent's background reads, so the page still shows the old score when they answer.
  const held: Route[] = [];
  await opponent.route('**/_serverFn/**', (route) => {
    if (route.request().method() === 'GET') held.push(route);
    else void route.continue();
  });

  await visit(admin, changed);
  await link(admin, 'Correct result').click();
  await button(admin, 'Continue').click();
  await enterSet(admin, 2, 6, 2);
  await button(admin, 'Review result').click();
  await button(admin, 'Send corrected score').click();
  await expect(h1(admin)).toHaveText('Result sent');

  await opponent.unroute('**/_serverFn/**');
  await button(opponent, 'Approve result').click();
  await expect(text(opponent, 'The score changed')).toBeVisible();
  for (const route of held) await route.continue().catch(() => {});
  await expect(main(opponent)).toContainText('2');
  await expect(button(opponent, 'Approve result')).toBeVisible();
  await shot(opponent, 'score-changed');
  let writes = 0;
  opponent.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/_serverFn/')) writes += 1;
  });
  await button(opponent, 'Approve result').dblclick();
  await expect(h1(opponent)).toHaveText('You said yes');
  expect(writes, 'writes sent by a double tap').toBe(1);
  await shot(opponent, 'pSEXy');

  await recordToReview(admin, race, [
    [6, 1],
    [6, 1]
  ]);
  const organizer = await actor(account('s05-organizer'));
  await recordToReview(organizer, race, [
    [6, 3],
    [6, 4]
  ]);
  await send(organizer);
  await button(admin, 'Send result').click();
  await expect(main(admin)).toContainText('Another result is already pending.');
  await expect(main(admin)).toContainText('your draft was not submitted');
  await expect(admin).toHaveURL(/\/record/);
  await expect(main(admin)).toContainText('Elm Race Court');
  await shot(admin, 'already-pending');
});
