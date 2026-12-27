import { expect, test } from '../../../e2e/verify-fixture';
import { account, home, region } from '../helpers';

test('275/274: attention rows, level change and chart from real history', async ({
  actor,
  shot
}) => {
  const reviewer = await actor(account('s08-reviewer'));
  await home(reviewer);
  const attention = region(reviewer, 'Needs your attention');
  const review = attention.getByRole('link', { name: /Review result 6.{1,3}4, 4.{1,3}6/ });
  await expect(review).toContainText(/From Pedro Lima · due \w{3},? \d{1,2}:\d{2}/);
  await expect(attention.getByRole('listitem')).toHaveCount(1);
  const level = region(reviewer, 'Your level');
  await expect(level).toContainText(/\+\d\.\d{2} last match/);
  await expect(level.locator('[data-level-chart]')).toBeVisible();
  await expect(level).toContainText(/Level trend over the last \d+ updates: from \d\.\d\d to \d/);
  await expect(level.getByRole('link', { name: /Riverside Padel ranking: #\d/ })).toBeVisible();
  await shot(reviewer, 'reviewer-home');

  const organizer = await actor(account('s08-organizer'));
  await home(organizer);
  const requests = region(organizer, 'Needs your attention').getByRole('link', {
    name: /1 player wants a place/
  });
  await expect(requests).toBeVisible();
  await shot(organizer, 'organizer-home');

  await review.click();
  await expect(reviewer).toHaveURL(/\/matches\/[0-9a-f-]{36}$/);
  await expect(reviewer.getByText('Riverside Court 3').first()).toBeVisible();
  await requests.click();
  await expect(organizer).toHaveURL(/\/matches\/[0-9a-f-]{36}$/);
  await expect(organizer.getByText('Riverside Open').first()).toBeVisible();
  await expect(organizer.getByText('Laura Mendes').first()).toBeVisible();
});
