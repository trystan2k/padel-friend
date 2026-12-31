import { test } from '../../../e2e/verify-fixture';
import {
  account,
  approve,
  button,
  expect,
  h1,
  link,
  main,
  matchPath,
  text,
  visit
} from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('04: sender did not play, last 24 hours, automatic confirmation', async ({ actor, shot }) => {
  const p1 = await actor(account('s04-p1'));
  const late = await matchPath(p1, 'Dune Late Court');
  const auto = await matchPath(p1, 'Dune Auto Court');

  const organizer = await actor(account('s04-organizer'));
  await visit(organizer, late);
  await expect(h1(organizer)).toHaveText(/^1[78] hours left$/);
  await expect(text(organizer, /^(30|31) of 48 hours$/)).toBeVisible();
  await expect(link(organizer, 'Correct result')).toBeVisible();
  await shot(organizer, 'JXjNs');

  await visit(p1, late);
  await expect(main(p1)).toContainText('Carmen Ruiz sent it on');
  await expect(text(p1, 'One yes from each pair confirms it.')).toBeVisible();
  await shot(p1, 'sLXK7-each-pair');
  await approve(p1, late);
  await expect(h1(p1)).toHaveText('You said yes');
  await expect(text(p1, 'The other pair still has to answer.')).toBeVisible();
  await expect(button(p1, "Something's wrong")).toHaveCount(0);
  await shot(p1, 'pSEXy');

  const p3 = await actor(account('s04-p3'));
  await visit(p3, late);
  await expect(text(p3, 'Your yes confirms it.')).toBeVisible();
  await shot(p3, 'sLXK7-yours');
  await approve(p3, late);
  await expect(h1(p3)).toHaveText('Result confirmed');
  await shot(p3, 'DsXAh-second-pair');

  await visit(p3, auto);
  await link(p3, 'Match report').click();
  await expect(h1(p3)).toHaveText('You lost 0–2');
  await expect(text(p3, 'It confirmed itself')).toBeVisible();
  await shot(p3, 'BcpYH-auto');
});
