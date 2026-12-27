import type { Route } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, rows, visit } from '../helpers';

test('279/281: an approved level review, from unread to read', async ({ actor, shot }) => {
  const player = await actor(account('s05-lowered'));
  await visit(player, '/notifications');

  // Hold the mark-as-read write, to see the unread screen before it turns to read.
  const held: Route[] = [];
  let holding = true;
  await player.route('**/_serverFn/**', async (route) => {
    if (holding && route.request().method() === 'POST') held.push(route);
    else await route.fallback();
  });
  await rows(player)
    .filter({ hasText: 'Your level review was approved' })
    .getByRole('link')
    .click();
  await expect(player).toHaveURL(/\/notifications\/[0-9a-f-]{36}$/);
  const main = player.getByRole('main');
  const title = main.getByRole('heading', { name: 'Your level review was approved' });
  const note = main.getByText('Recent results fit a 3.50 level.', { exact: true });
  await expect(title).toBeVisible();
  await expect(note).toBeVisible();
  await expect(main.getByText('Unread', { exact: true })).toBeVisible();
  const before = [await title.boundingBox(), await note.boundingBox()];

  await expect.poll(() => held.length).toBeGreaterThan(0);
  holding = false;
  await Promise.all(held.splice(0).map((route) => route.fallback()));
  await expect(main.getByText('Read', { exact: true })).toBeVisible();
  await expect(main.getByText('Unread', { exact: true })).toHaveCount(0);
  expect([await title.boundingBox(), await note.boundingBox()], 'layout moved').toEqual(before);

  await expect(
    main.getByText('Your level went down from 4.00 to 3.50.', { exact: true })
  ).toHaveCount(1);
  // Sign and icon carry the direction, not colour alone.
  const change = main.getByText('-0.50', { exact: true });
  await expect(change).toBeVisible();
  await expect(change.locator('svg')).toBeVisible();
  await expect(main.getByText(/^Note from the admin · /)).toBeVisible();
  await expect(main.getByRole('heading', { name: 'What this changes' })).toBeVisible();
  await expect(main).toContainText('Your next matches use 3.50');
  await expect(main).toContainText('Past results stay the same');
  await shot(player, 'level-approved');

  const denied = await actor(account('s05-denied'));
  await visit(denied, '/notifications');
  await rows(denied)
    .filter({ hasText: 'Your level review was denied' })
    .getByRole('link')
    .click();
  await expect(denied).toHaveURL(/\/notifications\/[0-9a-f-]{36}$/);
  const deniedMain = denied.getByRole('main');
  await expect(
    deniedMain.getByRole('heading', { name: 'Your level review was denied' })
  ).toBeVisible();
  await expect(deniedMain.getByText('Denied', { exact: true })).toBeVisible();
  await expect(deniedMain).toContainText('Your level stays as it was. No rating change was made.');
  await expect(deniedMain.getByText(/Your level went/)).toHaveCount(0);
  await expect(deniedMain.getByText('Your level', { exact: true })).toHaveCount(0);
  await shot(denied, 'level-denied');
});
