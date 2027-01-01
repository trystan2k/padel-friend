import { expect, test } from '../../../e2e/verify-fixture';
import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { copy, failReads, INTERCEPTED, leaveAndReturn } from '../helpers';

test('AC4, AC6: a sign-out in another tab removes the page while its reads fail', async ({
  actor,
  shot,
  allowBrowserError
}) => {
  INTERCEPTED.forEach(allowBrowserError);
  const t = copy('en');
  const first = await actor('preview.player3@example.com');
  await first.goto('/dashboard');
  await waitForHydratedPage(first);
  const second = await first.context().newPage();
  await second.goto('/me');
  await waitForHydratedPage(second);

  // Failing before the sign-out: the first tab leaves the moment it hears of it.
  await failReads(first);
  await second.getByRole('button', { name: t.signOut }).click();
  await expect(second).toHaveURL(/\/(login)?(\?.*)?$/);
  await leaveAndReturn(first).catch(() => undefined);

  await expect(first).toHaveURL(/\/login/);
  await expect(first.getByLabel(t.auth.loginEmailLabel)).toBeVisible();
  await shot(first, 'first-tab-signed-out');
  await second.close();
});
