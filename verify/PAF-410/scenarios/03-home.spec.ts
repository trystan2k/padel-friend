import { expect, test } from '../../../e2e/verify-fixture';
import { account, visit } from '../helpers';

test('03: Home follows the same rule', async ({ actor, shot }) => {
  const waiting = await actor(account('s03-waiting'));
  await visit(waiting, '/dashboard');
  const waitingNext = waiting.locator('#home-next-match article');
  await expect(waitingNext).toContainText('Magnolia Filling Court');
  await expect(waitingNext.getByText('Your group is filling', { exact: true })).toBeVisible();
  await expect(waitingNext).not.toContainText('reserve');
  const waitingRow = waiting.locator('#home-actions li');
  await expect(waitingRow).toHaveCount(1);
  await expect(waitingRow).toContainText('Your group is filling');
  await expect(waitingRow).toContainText('Magnolia Filling Court');
  await shot(waiting, 'home-filling');

  const queued = await actor(account('s03-queued'));
  await visit(queued, '/dashboard');
  const queuedNext = queued.locator('#home-next-match article');
  await expect(queuedNext).toContainText('Magnolia Queue Court');
  await expect(
    queuedNext.getByText("You're on the reserve list, place 1", { exact: true })
  ).toBeVisible();
  const queuedRow = queued.locator('#home-actions li');
  await expect(queuedRow).toHaveCount(1);
  await expect(queuedRow).toContainText("You're on the reserve list");
  await expect(queuedRow).toContainText('Magnolia Queue Court');
  await shot(queued, 'home-queue');

  const newcomer = await actor(account('s03-newcomer'));
  await visit(newcomer, '/dashboard');
  const places = newcomer.locator('#home-places li');
  await expect(places).toHaveCount(2);
  await expect(places.nth(0)).toContainText('Camellia Second Group Court');
  await expect(places.nth(0)).toContainText('4 places left');
  await expect(places.nth(1)).toContainText('Camellia Queue Court');
  await expect(places.nth(1)).not.toContainText(/places? left|more to play/);
  await shot(newcomer, 'home-places');
});
