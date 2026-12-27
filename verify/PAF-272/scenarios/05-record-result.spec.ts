import { expect, test } from '../../../e2e/verify-fixture';
import { account, visit } from '../helpers';

const MATCH = '/matches/2720a5a5-0000-4000-8000-000000000005';

test('276: the result starts from the planned pairs, and can change', async ({ actor, shot }) => {
  const organizer = await actor(account('s05-organizer'));
  await visit(organizer, MATCH);
  await organizer.getByRole('link', { name: 'Record result' }).first().click();
  await expect(organizer).toHaveURL(new RegExp(`${MATCH}/record`));

  const teams = organizer.locator('[data-result-section="teams"]');
  await expect(teams).toContainText(
    'These are the planned pairs. Confirm or change who played together.'
  );
  const team = (name: string) =>
    teams
      .locator('section')
      .filter({ has: organizer.getByRole('heading', { name, exact: true }) });
  await expect(team('Team A')).toContainText('Tomas Roca');
  await expect(team('Team A')).toContainText('Carlos Diaz');
  await expect(team('Team B')).toContainText('Ana Moreno');
  await expect(team('Team B')).toContainText('Pedro Lima');
  await shot(organizer, 'planned-teams');

  await teams.getByRole('button', { name: 'Change teams' }).click();
  await organizer.getByLabel('Team A · player 2').selectOption({ label: 'Ana Moreno' });
  await expect(organizer.getByLabel('Team B · player 1')).toHaveValue(
    await organizer
      .getByLabel('Team B · player 1')
      .locator('option', { hasText: 'Carlos Diaz' })
      .getAttribute('value')
      .then((value) => value!)
  );
  await teams.getByRole('button', { name: 'Change teams' }).click();
  await expect(team('Team A')).toContainText('Ana Moreno');
  await expect(team('Team B')).toContainText('Carlos Diaz');
  await organizer.getByRole('button', { name: 'Confirm teams' }).click();

  for (let i = 0; i < 6; i += 1)
    await organizer.getByRole('button', { name: 'Increase set 1, Team A' }).click();
  for (let i = 0; i < 3; i += 1)
    await organizer.getByRole('button', { name: 'Increase set 1, Team B' }).click();
  await organizer.getByRole('button', { name: /Set 1 completion/ }).click();
  await organizer.getByRole('button', { name: /Set 2 · Add set/ }).click();
  for (let i = 0; i < 6; i += 1)
    await organizer.getByRole('button', { name: 'Increase set 2, Team A' }).click();
  for (let i = 0; i < 4; i += 1)
    await organizer.getByRole('button', { name: 'Increase set 2, Team B' }).click();
  await organizer.getByRole('button', { name: /Set 2 completion/ }).click();
  // One hour ago on the match's clock (the seeded match started three hours ago).
  const played = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    dateStyle: 'short',
    timeStyle: 'short'
  })
    .format(new Date(Date.now() - 3_600_000))
    .replace(' ', 'T');
  await organizer.locator('input[type="datetime-local"]').fill(played);
  await organizer.getByRole('button', { name: 'Review', exact: true }).click();
  await organizer.getByRole('button', { name: 'Submit result' }).click();

  const pending = organizer.getByRole('region', { name: 'Pending · not confirmed' });
  await expect(pending).toBeVisible();
  await shot(organizer, 'result-sent');
  // Accepted by the server, with the swapped teams.
  await visit(organizer, MATCH);
  await expect(organizer.getByText(/Pending/).first()).toBeVisible();
  await expect(organizer.getByRole('main')).toContainText(/Team A\s*Tomas Roca\s*Ana Moreno\s*Team B\s*Carlos Diaz\s*Pedro Lima/);
  await shot(organizer, 'detail-after-result');
});
