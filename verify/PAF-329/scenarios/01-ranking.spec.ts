import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, community, h1, link, sheet, text, visit } from '../helpers';

test('01: ranking by level, load all, own row', async ({ actor, shot }) => {
  const member = await actor(account('s01-member'));
  const base = await community(member, 'Harbour Padel');
  await visit(member, `${base}/ranking`);

  // Hero: place, members and the gap line.
  await expect(text(member, '#31').first()).toBeVisible();
  await expect(text(member, 'of 58 members')).toBeVisible();
  await expect(text(member, /^0\.10 to catch \w+$/)).toBeVisible();

  const rows = member.getByRole('list', { name: 'Members by level' }).getByRole('listitem');
  await expect(rows).toHaveCount(50);
  const own = rows.filter({ hasText: 'Samuel Ortiz (you)' });
  await expect(own).toHaveCount(1);
  await expect(own).toContainText('Place 31');
  // Two equal levels share place 10; the next one is 12.
  await expect(rows.filter({ hasText: 'Place 10, shared' })).toHaveCount(2);
  await expect(rows.nth(11)).toContainText('Place 12');
  await shot(member, 'y4Zeg-by-level');

  const how = button(member, 'How it works');
  await how.click();
  await expect(sheet(member)).toContainText('How the ranking works');
  await expect(sheet(member)).toContainText('All 58 members, highest level first.');
  await shot(member, 'SHsUD-how');
  await button(member, 'Got it').click();
  await expect(sheet(member)).toHaveCount(0);
  await expect(how).toBeFocused();

  await button(member, 'Show more members').click();
  await expect(rows).toHaveCount(58);
  await expect(button(member, 'Show more members')).toHaveCount(0);
  const names = await rows.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
  expect(new Set(names).size, 'nobody twice').toBe(58);
  await shot(member, 'y4Zeg-all-loaded');

  // A row opens that player's statistics.
  await rows.first().getByRole('link').click();
  await expect(member).toHaveURL(/\/players\/[^/]+\?/);
  await expect(h1(member)).toHaveText('Player statistics');

  // The same place on the profile and on Home.
  await visit(member, `${base}/ranking`);
  await link(member, /Samuel Ortiz \(you\)|Place 31/).first().click();
  await expect(member).toHaveURL(/\/players\/[^/]+\?/);
  await expect(text(member, 'Community skill rank').first()).toBeVisible();
  await expect(text(member, '#31').first()).toBeVisible();
  await shot(member, 'profile-rank');
  await visit(member, '/dashboard');
  await expect(link(member, 'Harbour Padel ranking: #31 of 58')).toBeVisible();
  await shot(member, 'home-rank');
});
