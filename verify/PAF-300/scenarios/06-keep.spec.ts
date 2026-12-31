import { test } from '../../../e2e/verify-fixture';
import { account, button, expect, h1, link, main, matchPath, sheet, text, visit } from '../helpers';

test.describe.configure({ timeout: 240_000 });

const REASONS = ['Score', 'Teams', 'Players', 'Group', 'Match type', "It wasn't played", 'Other'];

test('06: dispute, then the admin keeps the result', async ({ actor, shot }) => {
  const opponent = await actor(account('s06-opp1'));
  const path = await matchPath(opponent, 'Fir Dispute Court');
  await visit(opponent, path);
  const wrong = button(opponent, "Something's wrong");
  await wrong.click();
  await expect(sheet(opponent).getByRole('radio')).toHaveText(REASONS);
  await sheet(opponent).getByRole('radio', { name: 'Other' }).click();
  await sheet(opponent).getByRole('button', { name: 'Send dispute' }).click();
  await expect(sheet(opponent)).toContainText('Add a note when selecting Other.');
  await opponent.keyboard.press('Escape');
  await expect(sheet(opponent)).toBeHidden();
  await expect(wrong).toBeFocused();
  await wrong.click();
  await sheet(opponent).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(opponent)).toBeHidden();
  await expect(wrong).toBeFocused();

  await wrong.click();
  await sheet(opponent).getByRole('radio', { name: 'Score' }).click();
  await sheet(opponent)
    .getByLabel('What should the score say?')
    .fill('Second set was 6-4\nnot 4-6');
  await expect(sheet(opponent)).toContainText('no level changes until then');
  await shot(opponent, 'H6VcqC');
  await sheet(opponent).getByRole('button', { name: 'Send dispute' }).click();
  await expect(h1(opponent)).toHaveText('Dispute sent');
  await expect(text(opponent, 'Disputed')).toBeVisible();
  await expect(main(opponent)).toContainText('“Second set was 6-4 not 4-6”');
  await expect(main(opponent)).toContainText('deadline is off');
  await expect(button(opponent, 'Done')).toBeVisible();
  await shot(opponent, 'Y0p4Wr');
  await button(opponent, 'Done').click();

  for (const [name, frame] of [
    ['s06-partner', 'VH7by-partner'],
    ['s06-opp2', 'VH7by']
  ] as const) {
    const page = await actor(account(name));
    await visit(page, path);
    await expect(h1(page)).toHaveText('Result disputed');
    await expect(main(page)).toContainText('Second set was 6-4 not 4-6');
    await expect(button(page, "Something's wrong")).toHaveCount(0);
    await expect(button(page, 'Approve result')).toHaveCount(0);
    await shot(page, frame);
  }

  const admin = await actor(account('s06-admin'));
  const second = await actor(account('s06-admin2'));
  await visit(admin, '/notifications');
  const notice = admin
    .locator('[data-notification-id]')
    .filter({ hasText: 'A result was disputed' });
  await expect(notice).toHaveCount(1);
  await notice.getByRole('link').first().click();
  await expect(admin).toHaveURL(new RegExp(`${path}/results/[0-9a-f-]+/dispute`));
  await expect(h1(admin)).toHaveText('Settle this result');
  const decisionUrl = new URL(admin.url()).pathname;
  await visit(second, decisionUrl);
  await expect(h1(second)).toHaveText('Settle this result');

  await expect(main(admin)).toContainText('Laia');
  await expect(main(admin)).toContainText('says the score is wrong');
  await expect(text(admin, 'You')).toHaveCount(0);
  await shot(admin, 'CWJkF');
  await admin.getByRole('radio', { name: /Keep it as sent/ }).click();
  await button(admin, 'Keep result').click();
  await expect(text(admin, 'Enter a reason.')).toBeVisible();
  await admin.getByLabel('Why keep it as sent?').fill('Both pairs showed me the score sheet');
  await shot(admin, 's4xrbl');

  await second.getByRole('radio', { name: /Keep it as sent/ }).click();
  await second.getByLabel('Why keep it as sent?').fill('I saw the match');

  await button(admin, 'Keep result').click();
  await expect(text(admin, 'Result kept. It is confirmed now.')).toBeVisible();
  await shot(admin, 'g0sY9');

  // The second admin's page may already have re-read the decision; otherwise their send is late.
  const late = button(second, 'Keep result');
  const decided = text(second, /A community admin decided|no longer disputed|already recorded/);
  await expect(late.or(decided).first()).toBeVisible();
  if (await late.isVisible()) await late.click();
  await expect(decided.first()).toBeVisible();
  await expect(button(second, 'Keep result')).toHaveCount(0);
  await shot(second, 'lHqej');

  await visit(admin, path);
  await link(admin, 'Match report').click();
  await expect(text(admin, 'An admin confirmed it')).toBeVisible();
  await shot(admin, 'BcpYH-admin-kept');
});
