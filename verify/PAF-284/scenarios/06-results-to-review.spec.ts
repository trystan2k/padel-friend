import { expect, test } from '../../../e2e/verify-fixture';
import { account, region, score, visit } from '../helpers';

// The sets as the viewer, on team B, reads them.
const SETS = {
  3: '4-6, 6-3, 5-7',
  1: '1-6, 2-6',
  4: '6-7, 0-6',
  2: '3-6, 4-6'
} as const;

test('287/290: results to review, and agreement with Home', async ({ actor, shot }) => {
  const viewer = await actor(account('s06-viewer'));
  await visit(viewer, '/matches/past');
  const review = region(viewer, 'Needs your review');
  const items = review.getByRole('listitem');
  // Earliest deadline first, three of four.
  await expect(items).toHaveCount(3);
  for (const [index, court] of ([3, 1, 4] as const).entries()) {
    await expect(items.nth(index)).toContainText(score(SETS[court]));
    await expect(items.nth(index)).toContainText('from Rui Alves');
    await expect(items.nth(index)).toContainText(/due [A-Z][a-z]{2}/);
    await expect(
      items.nth(index).getByRole('link', {
        name: new RegExp(`^Review result .*Aspen Court ${court},`)
      })
    ).toBeVisible();
  }
  await expect(review.getByText('1 more result to review', { exact: true })).toBeVisible();
  await shot(viewer, 'past-review');

  await visit(viewer, '/dashboard');
  const attention = region(viewer, 'Needs your attention');
  for (const court of [3, 1, 4, 2] as const)
    await expect(attention).toContainText(score(SETS[court]));
  await expect(attention.getByRole('link')).toHaveCount(4);
  await shot(viewer, 'home-before');

  await visit(viewer, '/matches/past');
  await items.nth(0).getByRole('link', { name: /Aspen Court 3/ }).click();
  await expect(viewer).toHaveURL(/\/matches\/[0-9a-f-]{36}$/);
  await expect(viewer.getByRole('main')).toContainText('Aspen Court 3');
  await viewer.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(viewer.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  // The button is renamed while the approval is recorded; shoot the finished page.
  await viewer.getByText('Results complete').waitFor();
  await shot(viewer, 'approved');

  await visit(viewer, '/matches/past');
  await expect(items).toHaveCount(3);
  for (const [index, court] of ([1, 4, 2] as const).entries())
    await expect(items.nth(index)).toContainText(score(SETS[court]));
  await expect(review.getByText(/more results? to review/)).toHaveCount(0);
  await shot(viewer, 'past-after');

  await visit(viewer, '/dashboard');
  await expect(attention.getByRole('link')).toHaveCount(3);
  for (const court of [1, 4, 2] as const)
    await expect(attention).toContainText(score(SETS[court]));
  await expect(attention).not.toContainText(score(SETS[3]));

  const submitter = await actor(account('s06-submitter'));
  await visit(submitter, '/matches/past');
  await expect(submitter.getByRole('list').first()).toBeVisible();
  await expect(region(submitter, 'Needs your review')).toHaveCount(0);
  await visit(submitter, '/dashboard');
  await expect(submitter.getByText(/Review result/)).toHaveCount(0);
});
