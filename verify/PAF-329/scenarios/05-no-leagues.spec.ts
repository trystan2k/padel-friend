import { expect, test } from '../../../e2e/verify-fixture';
import { account, community, link, text, visit } from '../helpers';

test('05: no leagues', async ({ actor, shot }) => {
  const admin = await actor(account('s05-admin'));
  const base = await community(admin, 'Meadow Padel');
  await visit(admin, `${base}/leagues`);
  await expect(text(admin, 'Start the first league')).toBeVisible();
  await expect(
    text(admin, 'Pick the dates. Every ranked match your community plays in them counts.')
  ).toBeVisible();
  await expect(link(admin, 'Create league')).toBeVisible();
  await shot(admin, 'ACbEE-admin');

  const member = await actor(account('s05-member'));
  await visit(member, `${base}/leagues`);
  await expect(text(member, 'An admin can start the first league.')).toBeVisible();
  await expect(link(member, 'Create league')).toHaveCount(0);
  await shot(member, 'ACbEE-member');
});
