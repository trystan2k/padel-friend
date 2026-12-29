import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, pills, visit } from '../helpers';

test('02: the answer to an accepted invitation', async ({ actor, shot }) => {
  const invitee = await actor(account('s02-invitee'));
  await visit(invitee, '/matches/my');
  const said = (text: string) => invitee.getByRole('status').getByText(text, { exact: true });
  const accept = (venue: string) =>
    invitee.getByRole('button', { name: `Accept invitation to ${venue}` }).click();

  await accept('Laurel Filling Court');
  await expect(said('Your group is filling')).toBeVisible();
  await expect(pills(card(invitee, 'Laurel Filling Court'))).toHaveText([
    'Group filling',
    'Friendly'
  ]);
  await shot(invitee, 'accepted-filling');

  await accept('Laurel Queue Court');
  await expect(said("You're on the reserve list, place 1")).toBeVisible();
  await expect(pills(card(invitee, 'Laurel Queue Court'))).toHaveText(['Reserve #1', 'Friendly']);
  await expect(pills(card(invitee, 'Laurel Filling Court'))).toHaveText([
    'Group filling',
    'Friendly'
  ]);
  await shot(invitee, 'accepted-queue');
});
