import { test } from '../../../e2e/verify-fixture';
import {
  account,
  approve,
  button,
  enterSet,
  expect,
  h1,
  main,
  matchPath,
  send,
  setPlayed,
  text,
  visit
} from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('03: two sets and an unfinished third; a stopped match', async ({ actor, shot }) => {
  const organizer = await actor(account('s03-organizer'));
  const straight = await matchPath(organizer, 'Cedar Straight Court');
  const stopped = await matchPath(organizer, 'Cedar Stopped Court');
  const opponent = await actor(account('s03-p3'));

  await visit(organizer, `${straight}/record`);
  await button(organizer, 'Continue').click();
  await enterSet(organizer, 1, 6, 2);
  await enterSet(organizer, 2, 6, 4);
  await expect(button(organizer, 'Add an unfinished third set')).toBeVisible();
  await shot(organizer, 'bBkPc');
  await button(organizer, 'Add an unfinished third set').click();
  await enterSet(organizer, 3, 6, 3);
  await expect(text(organizer, 'A completed third set requires the first two sets to be split 1–1.')).toBeVisible();
  await enterSet(organizer, 3, 3, 2);
  await expect(text(organizer, 'We stopped here')).toBeVisible();
  await expect(text(organizer, /You and \w+ win 2–0\./)).toBeVisible();
  await shot(organizer, 'fYzda');
  await button(organizer, 'Review result').click();
  await expect(h1(organizer)).toHaveText('Check and send');
  await setPlayed(organizer);
  await shot(organizer, 'review-unfinished-third');
  await send(organizer);
  await visit(opponent, straight);
  await expect.soft(main(opponent)).toContainText('Not finished');
  await shot(opponent, 'check-unfinished-third');
  await approve(opponent, straight);
  await expect(h1(opponent)).toHaveText('Result confirmed');
  await expect.soft(main(opponent)).toContainText('Not finished');

  await visit(organizer, `${stopped}/record`);
  await button(organizer, 'Continue').click();
  await enterSet(organizer, 1, 6, 3);
  await button(organizer, 'Review result').click();
  await expect(h1(organizer)).toHaveText('Check and send');
  await expect(text(organizer, 'Only one set was finished')).toBeVisible();
  await button(organizer, 'Back').click();
  await enterSet(organizer, 2, 2, 3);
  await expect(text(organizer, 'Use 6–0 to 6–4, 7–5 or 7–6.')).toBeVisible();
  await shot(organizer, 'wsXWA-stop');
  await button(organizer, 'We stopped here').click();
  await expect(text(organizer, 'It counts as incomplete')).toBeVisible();
  await button(organizer, 'Review result').click();
  await expect(h1(organizer)).toHaveText('Check and send');
  await expect(text(organizer, 'It counts as incomplete')).toBeVisible();
  await expect(text(organizer, 'No level changes')).toBeVisible();
  await expect(text(organizer, /^About /)).toHaveCount(0);
  await setPlayed(organizer);
  await shot(organizer, 'c0wbmu');
  await send(organizer);
  await visit(opponent, stopped);
  await shot(opponent, 'sLXK7-incomplete');
  await approve(opponent, stopped);
  await expect(h1(opponent)).toHaveText('Result confirmed');
  await expect(text(opponent, /Your level/)).toHaveCount(0);
  await shot(opponent, 'DsXAh-incomplete');
});
