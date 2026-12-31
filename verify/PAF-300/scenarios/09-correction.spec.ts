import { test } from '../../../e2e/verify-fixture';
import {
  account,
  button,
  enterSet,
  expect,
  h1,
  link,
  madrid,
  main,
  matchPath,
  sheet,
  text,
  visit
} from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('09: correction requested, cancelled, entered, checked, disputed and kept', async ({
  actor,
  shot
}) => {
  const player = await actor(account('s09-p1'));
  const path = await matchPath(player, 'Iris Correction Court');
  const adminCourt = await matchPath(player, 'Iris Admin Court');
  const admin = await actor(account('s09-admin'));

  await visit(player, path);
  await link(player, 'Match report').click();
  await link(player, /Request a correction/).click();
  await expect(h1(player)).toHaveText('What should change?');
  const address = new URL(player.url()).pathname;
  await expect(text(player, 'The organizer or an admin enters the right score.')).toBeVisible();
  await button(player, 'Request correction').click();
  await expect(text(player, 'Choose what is wrong.')).toBeVisible();
  await expect(text(player, 'Enter a reason.')).toBeVisible();
  await player.getByRole('radio', { name: 'Score' }).click();
  await player.getByLabel('What should the score say?').fill('We won the second set 6-4');
  await shot(player, 'N6dNk');
  await button(player, 'Request correction').click();
  await expect(h1(player)).toHaveText('Request sent');
  await shot(player, 'U9710');
  await visit(player, address);
  await expect(h1(player)).toHaveText('Request sent');
  await expect(button(player, 'Request correction')).toHaveCount(0);
  await shot(player, 'request-already-open');

  await visit(admin, address);
  await expect(h1(admin)).toHaveText('Correction requested');
  await button(admin, 'Cancel correction').click();
  await expect(button(admin, 'Cancel correction')).toHaveCount(0);
  await visit(admin, path);
  await expect(text(admin, 'Correction cancelled').first()).toBeVisible();
  await button(admin, 'Correction history').click();
  await expect(text(admin, /Correction requested \d/).first()).toBeVisible();
  await shot(admin, 'history-cancelled');

  await visit(player, address);
  await player.getByRole('radio', { name: 'Score' }).click();
  await player.getByLabel('What should the score say?').fill('We won both sets');
  await button(player, 'Request correction').click();
  await expect(h1(player)).toHaveText('Request sent');

  await visit(admin, address);
  await expect(text(admin, /says the score is wrong/)).toBeVisible();
  await shot(admin, 'oovY8');
  await link(admin, 'Enter corrected result').click();
  await expect(main(admin)).toContainText('Score: “We won both sets”');
  // Swap one player of each pair, then the score, the time and the court.
  await button(admin, 'Change teams').click();
  const slots = admin.locator('[data-result-section="teams"] select');
  const third = await slots.nth(2).inputValue();
  await slots.nth(1).selectOption(third);
  await button(admin, 'Continue').click();
  await enterSet(admin, 1, 6, 4);
  await enterSet(admin, 2, 6, 4);
  await button(admin, 'Review result').click();
  await button(admin, /Add the time you played|^Played (at |\d)/).click();
  await sheet(admin).getByLabel('Played on (Europe/Madrid)').fill(madrid(20 * 3_600_000));
  await sheet(admin).getByLabel('Court', { exact: true }).fill('Court 9');
  await sheet(admin).getByRole('button', { name: 'Save', exact: true }).click();
  await button(admin, 'Send corrected score').click();
  // The receipt gives way to the match: only a stored score puts the correction in review there.
  await expect(admin).not.toHaveURL(/\/record/);
  await expect(text(admin, 'Corrected result in review').first()).toBeVisible();

  await visit(player, address);
  await expect(h1(player)).toHaveText('Is this correction right?');
  const changes = player.getByRole('region', { name: 'What changes' });
  await expect(changes).toContainText('Set 2 becomes');
  await expect(changes).toContainText('The draw becomes your win');
  await expect(changes).toContainText(/play/);
  await expect(changes).toContainText('Court 9');
  await expect(changes).toContainText(/Played (at )?/);
  await expect(text(player, 'The current result stays valid until then.')).toBeVisible();
  await shot(player, 's5TRC');
  await button(player, 'Approve correction').click();
  await expect(h1(player)).toHaveText('You said yes');
  await shot(player, 'E2ZXi');

  // p3 moved to the other pair in the correction, p4 stayed: p4 has not answered yet.
  const opponent = await actor(account('s09-p4'));
  await visit(opponent, address);
  await button(opponent, "Something's wrong").click();
  await sheet(opponent).getByRole('radio', { name: 'Score' }).click();
  await sheet(opponent).getByRole('button', { name: 'Send dispute' }).click();
  await expect(h1(opponent)).toHaveText('Dispute sent');
  await shot(opponent, 'correction-dispute-sent');

  await visit(admin, path);
  await expect(text(admin, 'Corrected result disputed').first()).toBeVisible();
  await expect(main(admin)).toContainText('Score');
  await shot(admin, 'CBxOY');
  await visit(admin, address);
  await expect(h1(admin)).toHaveText('Corrected result disputed');
  await shot(admin, 'TSj3J');
  await button(admin, 'Resolve result').click();
  await sheet(admin).getByRole('radio', { name: /Keep the confirmed result/ }).click();
  await sheet(admin).getByLabel('Justification').fill('The first score was right');
  await shot(admin, 'aOYVT');
  await sheet(admin).getByRole('button', { name: 'Record decision' }).click();
  await expect(sheet(admin)).toBeHidden();
  await visit(admin, path);
  await expect(text(admin, /A community admin decided: Keep the result/)).toBeVisible();
  // The official score is unchanged: one set each.
  await link(admin, 'Match report').click();
  await expect(h1(admin)).toContainText('1–1');

  await visit(admin, adminCourt);
  await link(admin, 'Match report').click();
  await link(admin, /Request a correction/).click();
  await expect(text(admin, 'Next, you enter the right score.')).toBeVisible();
  await shot(admin, 'adujr');
});
