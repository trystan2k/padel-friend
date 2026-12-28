import { expect, test } from '../../../e2e/verify-fixture';
import { account, region, visit } from '../helpers';

test('287/290: organized by you, without playing', async ({ actor, shot }) => {
  const organizer = await actor(account('s08-organizer'));
  await visit(organizer, '/matches/past');
  const section = region(organizer, 'Organized by you');
  const rows = section.getByRole('link');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Alder Silent Court');
  await expect(rows.nth(0)).toContainText('result missing');
  await expect(rows.nth(1)).toContainText('Alder Recorded Court');
  await expect(rows.nth(1)).toContainText('completed');
  // Neither is in the history.
  await expect(organizer.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
    'Organized by you'
  ]);
  await expect(organizer.getByRole('main').getByRole('listitem').getByRole('link')).toHaveCount(2);
  await shot(organizer, 'organized');

  for (const [index, venue] of ['Alder Silent Court', 'Alder Recorded Court'].entries()) {
    await visit(organizer, '/matches/past');
    await rows.nth(index).click();
    await expect(organizer).toHaveURL(/\/matches\/[0-9a-f-]{36}$/);
    // The list names the venue too, so first see that it is gone.
    await expect(
      organizer.getByRole('heading', { level: 1, name: 'Matches', exact: true })
    ).toHaveCount(0);
    await expect(organizer.getByRole('main')).toContainText(venue);
  }
});
