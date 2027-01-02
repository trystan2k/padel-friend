import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, community, h1, leaguePath, link, sheet, text, visit } from '../helpers';

test('09: end a league, then a late result', async ({ actor, shot }) => {
  const admin = await actor(account('s09-admin'));
  const base = await community(admin, 'Granite Padel');
  const league = await leaguePath(admin, base, 'Granite Open');
  await visit(admin, league);

  const manage = button(admin, 'Manage');
  await manage.click();
  await shot(admin, 'VVxx4-manage-active');
  await sheet(admin).getByRole('button', { name: /^End league/ }).click();
  const end = admin.getByRole('alertdialog');
  await expect(end).toContainText('End Granite Open now?');
  await expect(end).toContainText('Hana wins the league');
  await expect(end).toContainText('1 result waiting for review');
  const keep = end.getByRole('button', { name: 'Keep it going' });
  await expect(keep).toBeFocused();
  await shot(admin, 'd6ANDN-end-sheet');
  await admin.keyboard.press('Escape');
  await expect(end).toHaveCount(0);
  await expect(manage).toBeFocused();

  await manage.click();
  await sheet(admin).getByRole('button', { name: /^End league/ }).click();
  await end.getByRole('button', { name: 'End league', exact: true }).click();
  await expect(h1(admin)).toHaveText('Hana won Granite Open');
  // The viewer is on the podium, so the subtitle does not repeat the place.
  await expect(text(admin, /You finished/)).toHaveCount(0);
  await expect(admin.getByRole('list').filter({ hasText: '1st place' })).toBeVisible();
  await shot(admin, 'xbIxj-final-admin');

  const member = await actor(account('s09-member'));
  await visit(member, league);
  await expect(h1(member)).toHaveText('Hana won Granite Open');
  await expect(text(member, /You finished/)).toHaveCount(0);
  await expect(member.getByRole('button', { name: /^(Updated|Corrected) on/ })).toHaveCount(0);

  // The member confirms the waiting result.
  await visit(member, '/dashboard');
  // The dashboard item names the sender, not the venue.
  await member.getByRole('link', { name: /^Review result/ }).click();
  await expect(member).toHaveURL(/\/matches\/[0-9a-f-]{36}/);
  const approve = member
    .getByRole('button', { name: 'Approve result' })
    .or(member.getByRole('link', { name: 'Approve result' }));
  await approve.first().click();
  await expect(member.getByRole('heading', { level: 1, name: 'Result confirmed' })).toBeVisible();

  await visit(member, league);
  const row = member.getByRole('button', { name: /^Updated on/ });
  await expect(row).toBeVisible();
  await expect(h1(member)).toHaveText('Hana won Granite Open');
  await expect(button(member, 'Audit trail')).toHaveCount(0);
  await shot(member, 'zy3BE-correction-row');

  await row.click();
  await expect(sheet(member)).toContainText('Two versions of the table');
  await shot(member, 'zy3BE-versions');
  await sheet(member).getByRole('radio', { name: /^First final table/ }).click();
  await sheet(member).getByRole('button', { name: 'Show first final table' }).click();
  await expect(member).toHaveURL(/\?version=1$/);
  await expect(text(member, 'You are viewing an older final version.')).toBeVisible();
  await shot(member, 'm2gwlx-older');
  await button(member, 'View latest version').click();
  await expect(member).toHaveURL(new RegExp(`${league}$`));
  await expect(text(member, 'You are viewing an older final version.')).toHaveCount(0);

  await visit(member, `${league}?version=99`);
  await expect(
    text(member, "That version of the table doesn't exist. This is the current one.")
  ).toBeVisible();
  await expect(row).toBeVisible();
  await button(member, 'About this league').click();
  await expect(text(member, /closed manually/)).toBeVisible();
  await expect(text(member, /This table was published on/)).toHaveCount(0);
  await shot(member, 'IjnhI-about-finished');

  await visit(admin, league);
  const audit = button(admin, 'Audit trail');
  await expect(audit).toHaveAttribute('aria-expanded', 'false');
  await shot(admin, 'JK9XU-audit-closed');
  await audit.click();
  await expect(text(admin, 'League closed')).toBeVisible();
  await expect(text(admin, 'Standings revised')).toBeVisible();
  await shot(admin, 'Cpzbx-audit-open');
  await expect(link(admin, 'League statistics')).toBeVisible();
});
