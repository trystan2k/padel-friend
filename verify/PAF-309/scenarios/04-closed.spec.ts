import { test } from '../../../e2e/verify-fixture';
import {
  account,
  card,
  cardHeading,
  expect,
  h1,
  link,
  matchPath,
  text,
  visit
} from '../helpers';

test('04: registration closed', async ({ actor, shot }) => {
  const organizer = await actor(account('s04-organizer'));
  const match = await matchPath(organizer, 'Copper Court');

  await visit(organizer, `${match}/requests`);
  await expect(h1(organizer)).toHaveText('Registration closed');
  await expect(text(organizer, '1 request ended without an answer.')).toBeVisible();
  await expect(cardHeading(organizer, 'Mariana is in')).toBeVisible();
  const expired = card(organizer, 'Beatriz got no answer');
  await expect(expired).toContainText('They have been told');
  await expect(expired).toContainText('Expired');
  await expect(organizer.getByRole('button', { name: /^(Approve|Decline|Add)/ })).toHaveCount(0);
  await expect(text(organizer, 'Groups are final.')).toBeVisible();
  await expect(link(organizer, 'See the players')).toBeVisible();
  await shot(organizer, 'bpomw-closed');

  const requester = await actor(account('s04-requester'));
  await visit(requester, match);
  await expect(text(requester, 'No answer in time')).toBeVisible();
  await expect(
    text(requester, 'Registration closed before the organizer replied. No place was held.')
  ).toBeVisible();
  await shot(requester, 'Za6r4-no-answer');
});
