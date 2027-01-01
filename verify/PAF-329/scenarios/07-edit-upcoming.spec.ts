import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, community, h1, leaguePath, sheet, text, visit } from '../helpers';

const BLOCKED = 'Waiting: this community already has an active league.';

test('07: edit with locked dates and upcoming league', async ({ actor, shot }) => {
  const admin = await actor(account('s07-admin'));
  const base = await community(admin, 'Birch Padel');
  const winter = await leaguePath(admin, base, 'Birch Winter');
  const extra = await leaguePath(admin, base, 'Birch Extra');
  const season = await leaguePath(admin, base, 'Birch Season');
  const manage = button(admin, 'Manage');
  const option = (name: RegExp) => sheet(admin).getByRole('button', { name });

  await visit(admin, winter);
  await expect(h1(admin)).toHaveText('Birch Winter');
  await expect(text(admin, 'Not started yet')).toBeVisible();
  await expect(text(admin, BLOCKED)).toHaveCount(0);
  await shot(admin, 'EYNdM-upcoming');
  await manage.click();
  await expect(option(/^Edit league/)).toBeVisible();
  await expect(option(/^Activate league/)).toHaveCount(0);
  await expect(option(/^End league/)).toHaveCount(0);

  await visit(admin, extra);
  await expect(text(admin, BLOCKED)).toBeVisible();
  await shot(admin, 'p3ZC0-blocked');
  await manage.click();
  await expect(option(/^Edit league/)).toBeVisible();
  await expect(option(/^Activate league/)).toContainText('Another league is active.');
  await expect(option(/^End league/)).toHaveCount(0);
  await shot(admin, 'GUYoQ-manage-upcoming');

  await visit(admin, season);
  await manage.click();
  await expect(option(/^End league/)).toHaveCount(0);
  await option(/^Edit league/).click();
  await expect(h1(admin)).toHaveText('Edit league');
  const name = admin.getByLabel(/^League name/);
  const starts = admin.getByLabel(/^Starts/);
  const ends = admin.getByLabel(/^Ends/);
  await expect(starts).toBeDisabled();
  await expect(ends).toBeDisabled();
  await expect(
    text(admin, 'Dates can no longer change because this league is closed or already used by matches.')
  ).toBeVisible();
  const values = [await name.inputValue(), await starts.inputValue(), await ends.inputValue()];
  await shot(admin, 'IOR5D-dates-locked');
  const description = admin.getByLabel(/^Description/);
  await description.fill('Autumn play at Birch, Tuesdays.');
  await button(admin, 'Save changes').click();
  await expect(text(admin, 'Changes saved.')).toBeVisible();
  await manage.click();
  await option(/^Edit league/).click();
  expect([await name.inputValue(), await starts.inputValue(), await ends.inputValue()]).toEqual(
    values
  );
  await expect(admin.getByLabel(/^Description/)).toHaveValue(
    'Autumn play at Birch, Tuesdays.'
  );

  const juniors = await community(admin, 'Birch Juniors');
  await visit(admin, await leaguePath(admin, juniors, 'Juniors Waiting'));
  await expect(text(admin, 'Ready to start: an owner or admin must activate it.')).toBeVisible();
  await shot(admin, 'qKvLn-by-hand');

  const member = await actor(account('s07-member'));
  for (const [path, title] of [
    [extra, 'Birch Extra'],
    [season, 'Birch Season']
  ] as const) {
    await visit(member, path);
    await expect(member.getByText(title, { exact: true }).first()).toBeVisible();
    await expect(button(member, 'Manage')).toHaveCount(0);
  }
});
