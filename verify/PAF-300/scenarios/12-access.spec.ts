import { test } from '../../../e2e/verify-fixture';
import { account, button, expect, h1, link, main, matchPath, text, visit } from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('12: blocked ranked result; access to the new routes; report not available', async ({
  actor,
  shot,
  allowBrowserError,
  page: visitor
}) => {
  // The member's and the outsider's refused reads are expected.
  allowBrowserError(/^(s12-member|s12-outsider): http (403|404)/);
  allowBrowserError(/status of (403|404)/);
  const player = await actor(account('s12-p1'));
  const blocked = await matchPath(player, 'Lime Blocked Court');
  const disputed = await matchPath(player, 'Lime Disputed Court');
  const hidden = await matchPath(player, 'Lime Private Court');

  await visit(player, blocked);
  await expect(text(player, "Can't count as Ranked yet")).toBeVisible();
  await expect(button(player, 'Approve result')).toHaveCount(0);
  await expect(text(player, /confirms itself/)).toHaveCount(0);
  await shot(player, 'blocked-check');
  await visit(player, disputed);
  await expect(text(player, "Can't count as Ranked yet")).toBeVisible();
  await shot(player, 'o6Tg2');

  await visit(player, hidden);
  await link(player, 'Match report').click();
  await expect(player).toHaveURL(/\/groups\//);
  const report = new URL(player.url()).pathname;

  const admin = await actor(account('s12-admin'));
  await visit(admin, disputed);
  await link(admin, 'Settle dispute').first().click();
  await expect(h1(admin)).toHaveText('Settle this result');
  await expect(text(admin, "Can't count as Ranked yet")).toBeVisible();
  await expect(link(admin, 'Continue to score')).toBeVisible();
  await shot(admin, 'w5Fki');
  const decision = new URL(admin.url()).pathname;
  const correction = decision.replace(/dispute$/, 'correction');

  for (const name of ['s12-organizer', 's12-otheradmin'] as const) {
    const page = await actor(account(name));
    await visit(page, decision);
    await expect(text(page, 'Settle this result')).toHaveCount(0);
    await expect(main(page)).not.toContainText(/Tania|Ulises|Xavi/);
    await shot(page, `denied-${name.slice(4)}`);
  }
  await visit(player, decision);
  await expect(text(player, 'Settle this result')).toHaveCount(0);
  await expect(main(player)).not.toContainText(/Tania|Ulises|Xavi/);
  await shot(player, 'denied-player');

  await visitor.goto(decision);
  await expect(visitor).toHaveURL(/\/login/);
  await visitor.goto(correction);
  await expect(visitor).toHaveURL(/\/login/);

  const outsider = await actor(account('s12-outsider'));
  await visit(outsider, correction);
  await expect(text(outsider, 'What should change?')).toHaveCount(0);
  await expect(main(outsider)).not.toContainText(/Tania|Ulises|Xavi/);
  await shot(outsider, 'denied-outsider');

  const member = await actor(account('s12-member'));
  await visit(member, report);
  await expect(text(member, 'This report isn’t available')).toBeVisible();
  await expect(text(member, 'You can still see the match.')).toBeVisible();
  await shot(member, 'brGQc');
});
