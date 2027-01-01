import { test } from '../../../e2e/verify-fixture';
import {
  account,
  actionBar,
  button,
  expect,
  h1,
  link,
  main,
  matchPath,
  text,
  visit
} from '../helpers';

test('07: a waiting player; no place is held', async ({ actor, shot }) => {
  const organizer = await actor(account('s07-organizer'));
  const open = await matchPath(organizer, 'Ruby Open Club');
  const full = await matchPath(organizer, 'Ruby Full Club');
  const requester = await actor(account('s07-requester'));

  for (const [path, name] of [
    [open, 'dq6Hz-open'],
    [full, 'sWeCA-full']
  ] as const) {
    await visit(requester, path);
    await button(requester, 'Request to play').click();
    await expect(text(requester, 'Waiting')).toBeVisible();
    await expect(text(requester, 'Ines has your request')).toBeVisible();
    await expect(text(requester, /^Sent /)).toBeVisible();
    await expect(text(requester, "You'll hear either way")).toBeVisible();
    await expect(text(requester, /^An answer by .+, or it expires$/)).toBeVisible();
    await expect(actionBar(requester)).toContainText('Need a sure place? Others are open now.');
    await expect(link(requester, 'Find another match')).toBeVisible();
    await expect(main(requester)).not.toContainText(/(?<!Not )your place|you're in|confirmed/i);
    if (path === open) {
      await expect(text(requester, 'You?')).toBeVisible();
      await expect(text(requester, 'No place is held while you wait')).toBeVisible();
    } else {
      await expect(text(requester, 'You?')).toHaveCount(0);
      await expect(text(requester, 'A yes means the reserve queue')).toBeVisible();
    }
    await shot(requester, name);
  }

  await visit(organizer, `${open}/requests`);
  await expect(h1(organizer)).toHaveText('1 request for 2 places');
  await button(organizer, 'Approve request from Tomas Rivera').click();
  await expect(h1(organizer)).toHaveText('Everyone has an answer');

  await visit(requester, open);
  await expect(text(requester, 'Your group is filling')).toBeVisible();
  await expect(text(requester, /^The organizer said yes at /)).toBeVisible();
  await expect(text(requester, 'Waiting')).toHaveCount(0);
  await shot(requester, 'Za6r4-approved');
});
