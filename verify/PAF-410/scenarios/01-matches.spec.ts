import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, pills, visit } from '../helpers';

const FILLING = 'Juniper Filling Court';
const QUEUE = 'Juniper Queue Court';
const FILLING_NOTE = "We'll notify you when your group is complete.";
const QUEUE_NOTE = "We'll notify you if a place opens.";

test('01: a filling group against a true queue on Matches, and group 2 open', async ({
  actor,
  shot
}) => {
  const waiting = await actor(account('s01-waiting'));
  await visit(waiting, '/matches/my');
  const filling = card(waiting, FILLING);
  await expect(pills(filling)).toHaveText(['Group filling', 'Friendly']);
  await expect(filling.getByText(FILLING_NOTE, { exact: true })).toBeVisible();
  await expect(waiting.getByRole('main')).not.toContainText('Reserve #');
  await shot(waiting, 'my-filling');

  const queued = await actor(account('s01-queued'));
  await visit(queued, '/matches/my');
  const queue = card(queued, QUEUE);
  await expect(pills(queue)).toHaveText(['Reserve #1', 'Friendly']);
  await expect(queue.getByText(QUEUE_NOTE, { exact: true })).toBeVisible();
  await expect(queue).not.toContainText('Group filling');
  await shot(queued, 'my-queue');

  const newcomer = await actor(account('s01-newcomer'));
  await visit(newcomer, '/matches');
  const second = card(newcomer, 'Juniper Second Group Court');
  await expect(second).toContainText('4 places left');
  await expect(second).not.toContainText('Reserve open');
  await expect(card(newcomer, 'Juniper Unlimited Court')).toContainText('4 more to play');
  await expect(card(newcomer, 'Juniper Seven Court')).toContainText('Reserve open');
  await shot(newcomer, 'available');
});
