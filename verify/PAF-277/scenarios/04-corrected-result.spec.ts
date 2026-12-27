import { expect, test } from '../../../e2e/verify-fixture';
import { account, openDetail, rows, visit } from '../helpers';

test('279/281: an older notice never shows newer data', async ({ actor, shot }) => {
  const player = await actor(account('s04-viewer'));
  await visit(player, '/notifications');
  // The notice of the first confirmation still names the first score.
  const old = rows(player)
    .filter({ hasText: 'A match result was confirmed' })
    .filter({ hasText: '6–4, 6–3 · Quarry Court' });
  await expect(old).toHaveCount(1);
  await openDetail(player, old);

  const main = player.getByRole('main');
  await expect(main.getByText('Replaced', { exact: true })).toBeVisible();
  const lines = main.getByRole('table', { name: 'Score by set' }).locator('tbody tr');
  // The viewer's pair comes first: only the two sets of the first version, no third one.
  await expect(lines.nth(0).getByRole('cell')).toHaveText(['4', '3', '–Not played']);
  await expect(lines.nth(1).getByRole('cell')).toHaveText(['6', '6', '–Not played']);
  await expect(main.getByText('Your level', { exact: true })).toHaveCount(0);
  await expect(
    main.getByText('Historical version 1. Review current proposal.', { exact: true })
  ).toBeVisible();
  const current = main.getByRole('link', { name: 'Review current proposal' });
  await expect(current).toBeVisible();
  await shot(player, 'replaced');

  await current.click();
  await expect(player).toHaveURL(/\/matches\/[0-9a-f-]{36}\?result_group=1&/);
  await expect(player.locator('#result-group-1')).toBeVisible();
  await shot(player, 'current-result');
});
