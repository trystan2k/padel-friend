import { test } from '../../../e2e/verify-fixture';
import {
  account,
  approve,
  button,
  enterSet,
  expect,
  h1,
  link,
  madrid,
  main,
  matchPath,
  setFields,
  setPlayed,
  sheet,
  text,
  visit
} from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('02: friendly draw, invalid set, time and court, offline', async ({
  actor,
  shot,
  allowBrowserError
}) => {
  allowBrowserError(/net::ERR_INTERNET_DISCONNECTED/);
  const organizer = await actor(account('s02-organizer'));
  const path = await matchPath(organizer, 'Birch Friendly Court');
  await visit(organizer, `${path}/record`);
  await button(organizer, 'Continue').click();

  await enterSet(organizer, 1, 6, 5);
  await button(organizer, 'Review result').click();
  await expect(h1(organizer)).toHaveText('Enter the score');
  await expect(setFields(organizer, 1).first()).toBeFocused();
  await expect(text(organizer, "Fix set 1 first. 6–5 isn't finished.")).toBeVisible();
  await expect(text(organizer, 'Use 6–0 to 6–4, 7–5 or 7–6.')).toBeVisible();
  await expect(setFields(organizer, 1).first()).toHaveAttribute('aria-invalid', 'true');
  await expect(text(organizer, /win 2–|It's a draw|incomplete/)).toHaveCount(0);
  await shot(organizer, 'wsXWA');

  const minus = button(organizer, /^Decrease set 1,/).nth(1);
  for (const target of [minus, button(organizer, /^Increase set 1,/).nth(1)]) {
    const box = (await target.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await minus.click();
  await minus.click();
  await expect(setFields(organizer, 1).nth(1)).toHaveValue('3');
  await enterSet(organizer, 2, 4, 6);
  await expect(text(organizer, "It's a draw, one set each.")).toBeVisible();
  const third = organizer.getByRole('switch', { name: 'You finished a third set' });
  await expect(third).not.toBeChecked();
  await shot(organizer, 'XySt5');
  await third.click();
  await enterSet(organizer, 3, 6, 2);
  await third.click();
  await expect(organizer.getByRole('group', { name: 'Set 3' })).toHaveCount(0);
  await third.click();
  await expect(setFields(organizer, 3).nth(0)).toHaveValue('6');
  await expect(setFields(organizer, 3).nth(1)).toHaveValue('2');
  await third.click();
  await button(organizer, 'Review result').click();

  await expect(h1(organizer)).toHaveText('Check and send');
  await expect(main(organizer)).toContainText('Birch Padel · Friendly');
  await expect(text(organizer, 'No level changes')).toBeVisible();
  await expect(text(organizer, /^About /)).toHaveCount(0);

  await button(organizer, /Add the time you played/).click();
  const time = sheet(organizer).getByLabel('Played on (Europe/Madrid)');
  await time.fill('2026-10-25T02:30');
  await expect(sheet(organizer).getByText('This time occurs twice. Choose its UTC offset.')).toBeVisible();
  await expect(sheet(organizer).getByRole('radio')).toHaveCount(2);
  await shot(organizer, 'AqK5W');
  await time.fill(madrid(2 * 3_600_000));
  await sheet(organizer).getByLabel('Court', { exact: true }).fill('Court 7');
  await shot(organizer, 'sutFE');
  await sheet(organizer).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(organizer)).toBeHidden();
  await setPlayed(organizer, 'Court 7');
  await expect(text(organizer, /Played \d\d:\d\d on Court 7/)).toBeVisible();
  await shot(organizer, 'NZk5H');

  await organizer.context().setOffline(true);
  await expect(text(organizer, 'Result not sent. Reconnect to submit; your draft stays here.')).toBeVisible();
  await expect(button(organizer, 'Send result')).toBeDisabled();
  await expect(main(organizer)).toContainText('Birch Friendly Court');
  await expect(text(organizer, /Played \d\d:\d\d on Court 7/)).toBeVisible();
  await shot(organizer, 'offline');
  await organizer.context().setOffline(false);
  await button(organizer, 'Send result').click();
  await expect(organizer).not.toHaveURL(/\/record/);
  await expect(h1(organizer)).toHaveText('Result sent');
  await expect(text(organizer, 'Nothing counts yet')).toBeVisible();
  await expect(text(organizer, /^No level( or league)? changes$/)).toHaveCount(0);
  await shot(organizer, 'alZmm-friendly');

  const opponent = await actor(account('s02-p3'));
  await visit(opponent, path);
  await expect(h1(opponent)).toHaveText('Is this score right?');
  await shot(opponent, 'sLXK7-friendly');
  await approve(opponent, path);
  await expect(h1(opponent)).toHaveText('Result confirmed');
  await expect(text(opponent, /Your level/)).toHaveCount(0);
  await shot(opponent, 'DsXAh-friendly');
  await button(opponent, 'Done').click();
  await link(opponent, 'Match report').click();
  await expect(h1(opponent)).toHaveText('Draw, 1–1');
  await expect(text(opponent, 'Your level')).toHaveCount(0);
  await shot(opponent, 'report-friendly');
});
