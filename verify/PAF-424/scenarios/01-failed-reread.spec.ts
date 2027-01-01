import { expect, test } from '../../../e2e/verify-fixture';
import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { copy, failReads, INTERCEPTED, leaveAndReturn } from '../helpers';

test('AC1, AC2: a failed re-read keeps the match and what was typed, then recovers', async ({
  actor,
  shot,
  allowBrowserError
}) => {
  INTERCEPTED.forEach(allowBrowserError);
  const t = copy('en');
  const organizer = await actor('preview.player1@example.com');
  await organizer.goto('/matches/my');
  await waitForHydratedPage(organizer);
  await organizer.getByRole('link', { name: /Verify 424 Court/ }).first().click();
  await organizer.getByRole('button', { name: t.matches.management.actions }).click();
  await organizer.getByRole('menuitem', { name: t.matches.management.cancelMatch }).click();
  const dialog = organizer.getByRole('dialog', { name: t.matches.management.cancelTitle });
  const reason = dialog.getByRole('textbox');
  await reason.fill('Court is being repaired');
  const address = organizer.url();

  const recover = await failReads(organizer);
  const failed = organizer.waitForResponse((response) => response.status() === 500);
  await leaveAndReturn(organizer);
  await failed;
  const stale = organizer.getByText(t.accessibility.stale, { exact: true }).filter({ visible: true });
  await expect(stale.first()).toBeAttached();
  await expect(reason).toHaveValue('Court is being repaired');
  await expect(organizer.getByRole('heading', { name: t.loadError.title })).toHaveCount(0);
  expect(organizer.url()).toBe(address);
  await dialog.getByRole('button', { name: t.matches.management.keepMatch }).click();
  await expect(organizer.getByRole('button', { name: t.accessibility.retry })).toBeVisible();
  await shot(organizer, 'match-kept-with-notice');

  await recover();
  await leaveAndReturn(organizer);
  await expect(organizer.getByRole('button', { name: t.accessibility.retry })).toHaveCount(0);
  await shot(organizer, 'match-recovered');
});
