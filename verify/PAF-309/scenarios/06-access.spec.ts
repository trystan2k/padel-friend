import { test } from '../../../e2e/verify-fixture';
import { account, expect, h1, main, matchPath, text, visit } from '../helpers';

test('06: only the organizer; the empty page', async ({ actor, shot }) => {
  const organizer = await actor(account('s06-organizer'));
  const asked = await matchPath(organizer, 'Jade Asked Court');
  const quiet = await matchPath(organizer, 'Jade Quiet Court');

  await visit(organizer, quiet);
  await expect(text(organizer, 'Jade Quiet Court').first()).toBeVisible();
  await expect(organizer.locator('a[href$="/requests"]')).toHaveCount(0);
  await visit(organizer, `${quiet}/requests`);
  await expect(h1(organizer)).toHaveText('No place requests');
  await expect(
    text(organizer, 'Requests from guests and players outside the level range show up here.')
  ).toBeVisible();
  await shot(organizer, 'GASRL-empty');

  for (const name of ['s06-member', 's06-requester', 's06-visitor']) {
    const page = await actor(account(name));
    const short = name.slice(4);
    await visit(page, asked);
    await expect(text(page, 'Jade Asked Court').first()).toBeVisible();
    await expect(page.locator('a[href$="/requests"]')).toHaveCount(0);
    await expect(main(page)).not.toContainText(/place request/i);
    await shot(page, `match-${short}`);
    await visit(page, `${asked}/requests`);
    await expect(text(page, 'This match is unavailable.')).toBeVisible();
    await expect(main(page)).not.toContainText(/Sofia|Lara|\d+ requests?/);
    await expect(page.getByRole('button', { name: /^(Approve|Decline)/ })).toHaveCount(0);
    await shot(page, `denied-${short}`);
  }
});
