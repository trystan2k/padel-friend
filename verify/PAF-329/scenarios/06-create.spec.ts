import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, community, day, h1, link, text, visit } from '../helpers';

const short = (date: string) =>
  new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    ...(date.slice(0, 4) !== day().slice(0, 4) && { year: 'numeric' as const }),
    timeZone: 'UTC'
  }).format(new Date(`${date}T00:00:00Z`));

test('06: create a league', async ({ actor, shot }) => {
  const admin = await actor(account('s06-admin'));
  const base = await community(admin, 'Orchard Padel');
  await visit(admin, `${base}/leagues`);
  await link(admin, 'Create league').click();
  await expect(h1(admin)).toHaveText('New league');

  const name = admin.getByLabel(/^League name/);
  const starts = admin.getByLabel(/^Starts/);
  const ends = admin.getByLabel(/^Ends/);
  const submit = button(admin, 'Create league');
  await shot(admin, 'ik5JC-empty');

  await submit.click();
  await expect(text(admin, 'Give the league a name.')).toBeVisible();
  await expect(text(admin, 'Choose an end date.')).toBeVisible();
  await expect(name).toBeFocused();

  // The row of the active league opens it.
  await link(admin, /Orchard Autumn is still active/).click();
  await expect(h1(admin)).toBeVisible();
  await expect(admin).toHaveURL(/\/leagues\/[0-9a-f-]{36}$/);
  await admin.goBack();
  await expect(h1(admin)).toHaveText('New league');

  await name.fill('Orchard Spring');
  await starts.fill(day(10));
  await ends.fill(day(5));
  await submit.click();
  await expect(text(admin, `Choose a date after ${short(day(10))}.`)).toBeVisible();
  await expect(ends).toBeFocused();
  await shot(admin, 'MYsDp-dates-to-fix');

  const season = admin.locator('form p');
  await ends.fill(day(37));
  await expect(season.filter({ hasText: 'A 4-week season.' })).toBeVisible();
  await ends.fill(day(39));
  await expect(season.filter({ hasText: 'A 30-day season.' })).toBeVisible();
  await admin.getByLabel(/^Description/).fill('Spring evenings at Orchard.');
  await shot(admin, 'PmItI-description');

  await admin.getByText('When I end it', { exact: true }).click();
  await expect(ends).toHaveCount(0);
  await expect(text(admin, `Starts ${short(day(10))}. You decide when it ends.`)).toBeVisible();
  await shot(admin, 'manual-end');
  await admin.getByText('On a date', { exact: true }).click();
  await ends.fill(day(39));

  await submit.dblclick();
  await expect(admin).toHaveURL(/\/leagues\/[0-9a-f-]{36}$/);
  await expect(admin.getByText('Orchard Spring', { exact: true }).first()).toBeVisible();
  await shot(admin, 'new-league');
  await visit(admin, `${base}/leagues`);
  await expect(link(admin, 'Orchard Spring')).toHaveCount(1);
});
