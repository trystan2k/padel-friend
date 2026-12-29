import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, actionBar, expectFindAnother, matchPath, visit } from '../helpers';

/** One bar, with both answers. */
async function expectOneAnswerBar(page: Page) {
  await expect(actionBar(page)).toHaveCount(1);
  await expect(actionBar(page).getByRole('button')).toHaveText([
    'Accept invitation',
    'Decline invitation'
  ]);
}

test('09: invitations and access', async ({ actor, shot }) => {
  const invitee = await actor(account('s09-invitee'));
  const invited = await matchPath(invitee, 'Juniper Invite Court');
  const members = await matchPath(invitee, 'Juniper Private Court');

  const second = await actor(account('s09-second'));
  await visit(second, await matchPath(second, 'Juniper Full Court'));
  await expectOneAnswerBar(second);
  await expect(second.getByRole('main')).toContainText(
    'This match is full. Your invitation remains pending.'
  );
  await shot(second, 'Fyhbv-invited-full');

  await visit(invitee, invited);
  await expectOneAnswerBar(invitee);
  await shot(invitee, 'Fyhbv-invited');
  await actionBar(invitee).getByRole('button', { name: 'Decline invitation' }).click();
  await expect(invitee.getByRole('heading', { name: 'Invitation declined' })).toBeVisible();
  await expectFindAnother(invitee);
  await shot(invitee, 'Fyhbv-declined');

  const outsider = await actor(account('s09-outsider'));
  for (const path of [members, `${members}/players`]) {
    await visit(outsider, path);
    const main = outsider.getByRole('main');
    await expect(main).toContainText('This match is unavailable.');
    await expect(main).not.toContainText(/Sofia|Arranz|Tomas|Vera|Juniper/);
  }
  await shot(outsider, 'unavailable');
});
