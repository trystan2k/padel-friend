import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, community, link, tabs, text, visit } from '../helpers';

const SERVER = '**/_serverFn/**';

test('03: ranking by league and failures', async ({ actor, shot, allowBrowserError }) => {
  // The read this scenario drops on purpose.
  allowBrowserError(/net::ERR_FAILED/);
  const member = await actor(account('s03-member'));
  const base = await community(member, 'Lagoon Padel');

  await visit(member, `${base}/ranking?by=league`);
  const chips = member.getByRole('radiogroup', { name: 'Rank by' });
  await expect(chips.getByRole('radio', { name: 'Lagoon League' })).toBeChecked();
  // Hero by wins: second, level with the player who shares the place.
  await expect(text(member, '#2').first()).toBeVisible();
  await expect(text(member, 'of 5 players')).toBeVisible();
  await expect(text(member, '1 won, 1 lost')).toBeVisible();
  await expect(text(member, /^Level with Ferran$/)).toBeVisible();
  await expect(link(member, 'Full standings')).toBeVisible();
  await expect(link(member, 'Next league match')).toBeVisible();
  await expect(text(member, /Lagoon Next Court/)).toBeVisible();
  await expect(
    text(member, 'Most wins leads. Ties go to fewer losses, then set difference.')
  ).toBeVisible();
  await shot(member, 'WF3uW-by-league');

  await visit(member, `${base}/ranking?by=nonsense`);
  await expect(chips.getByRole('radio', { name: 'By level' })).toBeChecked();
  await expect(member.getByRole('list', { name: 'Members by level' })).toBeVisible();

  // The member list read fails when the tab is opened.
  await visit(member, base);
  await member.route(SERVER, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('unranked') && body.includes('behind')) return route.abort();
    return route.fulfill({ response, body });
  });
  await tabs(member).getByRole('link', { name: 'Ranking', exact: true }).click();
  await expect(text(member, "The ranking didn't load")).toBeVisible();
  await expect(
    text(member, 'Your level and results are safe. Check your connection and try again.')
  ).toBeVisible();
  await shot(member, 'kMkqi-load-failed');
  await member.unroute(SERVER);
  await button(member, 'Try again').click();
  await expect(member.getByRole('list', { name: 'Members by level' })).toBeVisible();
  await expect(text(member, "The ranking didn't load")).toHaveCount(0);
});
