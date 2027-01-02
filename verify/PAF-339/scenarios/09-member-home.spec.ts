import { expect, test } from '../../../e2e/verify-fixture';
import { account, communityPath, h1, link, main, region, text, visit } from '../helpers';

test('09: community home, member', async ({ actor, shot }) => {
  const member = await actor(account('s09-member'));
  const base = await communityPath(member, 'Willow Grove');
  await visit(member, base);

  const about = region(member, 'About this community');
  await expect(about).toContainText('After-work padel and weekend games.');
  await expect(about.getByRole('listitem')).toHaveText(['Private', 'Madrid']);
  // Members, played this week, upcoming.
  await expect(about.locator('dt')).toHaveText(['members', 'active this week', 'upcoming']);
  await expect(about.locator('dd')).toHaveText(['5', '4', '3']);

  const upcoming = region(member, 'Upcoming matches');
  await expect(upcoming.getByRole('article')).toHaveCount(2);
  const places = region(member, 'Your place here');
  const byLevel = places.getByRole('link', { name: /^\d(st|nd|rd|th) of 5 by level$/ });
  await expect(byLevel).toBeVisible();
  const place = /^\d/.exec((await byLevel.getAttribute('aria-labelledby').then((id) =>
    member.locator(`[id="${id}"]`).innerText()
  )))![0];
  const league = places.getByRole('link', { name: /^\d(st|nd|rd|th) of \d in Willow Autumn$/ });
  await expect(league).toHaveAccessibleDescription(/\d won, \d lost/);

  // Nothing of an admin.
  await expect(region(member, 'Run the community')).toHaveCount(0);
  await expect(region(member, 'Join requests')).toHaveCount(0);
  await expect(text(member, /want(s)? to join/)).toHaveCount(0);
  await expect(main(member).locator('a[href*="/admin"]')).toHaveCount(0);
  await expect(link(member, 'Community settings')).toHaveCount(0);
  await shot(member, 'Ex7RD-member');

  // The number of the strip is the length of the list behind "All matches".
  await upcoming.getByRole('link', { name: 'All matches' }).click();
  await expect(member).toHaveURL(/\/matches\?.*community=/);
  await expect(main(member).getByRole('article')).toHaveCount(3);

  // The same place on the Ranking tab and on Home.
  await visit(member, base);
  await byLevel.click();
  await expect(member).toHaveURL(new RegExp(`${base}/ranking$`));
  await expect(text(member, `#${place}`).first()).toBeVisible();
  await expect(text(member, 'of 5 members')).toBeVisible();
  await visit(member, '/dashboard');
  await expect(link(member, `Willow Grove ranking: #${place} of 5`)).toBeVisible();

  await visit(member, base);
  await league.click();
  await expect(member).toHaveURL(new RegExp(`${base}/leagues/[0-9a-f-]{36}$`));
  await expect(main(member)).toContainText('Willow Autumn');
  await visit(member, base);
  await places.getByRole('link', { name: 'Community statistics' }).click();
  await expect(member).toHaveURL(new RegExp(`${base}/statistics`));
  await expect(h1(member)).toBeVisible();
});
