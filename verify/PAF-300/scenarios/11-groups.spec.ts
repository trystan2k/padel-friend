import { test } from '../../../e2e/verify-fixture';
import { account, button, expect, h1, link, main, matchPath, text, visit } from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('11: several groups, the waiting one first, actions per role kept', async ({
  actor,
  shot
}) => {
  const viewer = await actor(account('s11-p02'));
  const groups = await matchPath(viewer, 'Koa Groups Court');
  const missing = await matchPath(viewer, 'Koa Missing Court');
  const done = await matchPath(viewer, 'Koa Done Court');

  await visit(viewer, groups);
  await expect(h1(viewer)).toHaveText('1 of 3 confirmed');
  await expect(text(viewer, 'Group 1 is waiting for you or Carlos.').or(text(viewer, /^Group 1 is waiting for you or \w+\.$/))).toBeVisible();
  await expect(button(viewer, 'Approve result')).toBeVisible();
  await expect(button(viewer, "Something's wrong")).toBeVisible();
  const list = viewer.getByRole('region', { name: 'Other groups' });
  await expect(list).toContainText('Confirmed');
  await expect(list).toContainText('Disputed');
  await shot(viewer, 'GMcbD');

  await list.getByRole('link').filter({ hasText: 'Disputed' }).click();
  await expect(viewer).toHaveURL(/result_group=3/);
  await expect(main(viewer)).toContainText('First set was 7-6');
  await shot(viewer, 'TRc3h');
  await list.getByRole('link').filter({ hasText: 'Confirmed' }).click();
  await expect(h1(viewer)).toHaveText(/won 2–0/);
  await visit(viewer, `${groups}?result_group=1`);
  await expect(button(viewer, 'Approve result')).toBeVisible();
  await shot(viewer, 'vdSg7');
  await visit(viewer, `${groups}?result_group=99`);
  await expect(h1(viewer)).toHaveText('1 of 3 confirmed');
  await expect(button(viewer, 'Approve result')).toBeVisible();

  const watcher = await actor(account('s11-watcher'));
  await visit(watcher, groups);
  await expect(watcher.getByRole('region', { name: 'Groups' })).toContainText('Disputed');
  await expect(button(watcher, 'Approve result')).toHaveCount(0);
  await shot(watcher, 'mKDWO');
  await visit(watcher, `${groups}?result_group=1`);
  await expect(button(watcher, 'Approve result')).toHaveCount(0);
  await shot(watcher, 'lUTwf');

  const organizer = await actor(account('s11-organizer'));
  const admin = await actor(account('s11-admin'));
  await visit(organizer, `${missing}?result_group=2`);
  await expect(link(organizer, 'Record result')).toBeVisible();
  await button(organizer, 'Match details').click();
  await shot(organizer, 'u0AZIu');
  await visit(admin, `${missing}?result_group=2`);
  await expect(link(admin, 'Record result')).toBeVisible();
  await visit(admin, `${groups}?result_group=1`);
  await expect(link(admin, 'Correct result')).toBeVisible();
  await visit(organizer, `${groups}?result_group=3`);
  await expect(link(organizer, 'Correct result')).toBeVisible();
  await visit(admin, `${groups}?result_group=3`);
  await expect(link(admin, 'Settle dispute').first()).toBeVisible();
  await shot(admin, 'settle-picked-group');
  await visit(admin, done);
  await expect(h1(admin)).toHaveText('All 2 confirmed');
  await shot(admin, 'ehU5p');

  await visit(viewer, done);
  await expect(h1(viewer)).toHaveText('All 2 confirmed');
  await expect(link(viewer, 'Match report')).toBeVisible();
    await shot(viewer, 'u6KFJb');

  // The correction card under a group, after a player asked for a correction.
  await link(viewer, 'Match report').click();
  await link(viewer, /Request a correction/).click();
  await viewer.getByRole('radio', { name: 'Score' }).click();
  await viewer.getByLabel('What should the score say?').fill('6-4 in the second set');
  await button(viewer, 'Request correction').click();
  await expect(h1(viewer)).toHaveText('Request sent');
  await visit(viewer, done);
  await expect(link(viewer, 'Open correction')).toBeVisible();
  await shot(viewer, 'creKZ');

  await visit(viewer, `${groups}?result_group=1`);
  await button(viewer, 'Approve result').click();
  await expect(h1(viewer)).toHaveText('Result confirmed');
  await shot(viewer, 'DsXAh');
  await button(viewer, 'Done').click();
  await expect(h1(viewer)).toHaveText('2 of 3 confirmed');
});
