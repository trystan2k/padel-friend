import { watchBrowserErrors } from '../../../e2e/browser-error-gate';
import { test } from '../../../e2e/verify-fixture';
import {
  account,
  button,
  card,
  cardHeading,
  expect,
  matchPath,
  text,
  visit
} from '../helpers';

test('03: a request that changed', async ({ actor, shot }) => {
  const organizer = await actor(account('s03-organizer'));
  const match = await matchPath(organizer, 'Amber Court');
  const requester = await actor(account('s03-requester'));
  await visit(requester, match);
  await expect(text(requester, 'No place is held while you wait')).toBeVisible();

  await visit(organizer, '/community');
  const community = await organizer
    .locator('a[href^="/community/"]')
    .filter({ hasText: 'Amber Padel' })
    .first()
    .getAttribute('href');
  expect(community).toBeTruthy();

  await visit(organizer, `${match}/requests`);
  const approve = button(organizer, 'Approve request from Bruno Salas');
  await expect(approve).toBeVisible();

  // The community turns private in a second tab, so the requests page is not read again.
  const settings = await organizer.context().newPage();
  const errors = watchBrowserErrors(settings);
  const id = /\/community\/([0-9a-f-]{36})/.exec(community!)![1];
  await visit(settings, `/community/${id}/admin/settings`);
  await settings.getByTestId('settings-visibility-control').selectOption('private');
  await settings.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(settings.getByRole('status').filter({ hasText: /saved/i })).toBeVisible();
  await settings.close();
  expect(errors()).toEqual([]);

  await expect(card(organizer, 'Bruno Salas')).not.toContainText("can't be added");
  await approve.click();
  await expect(
    organizer.getByRole('paragraph').filter({ hasText: "Bruno's request changed before your answer." })
  ).toBeVisible();
  const changed = card(organizer, "Bruno can't be added");
  await expect(changed).toContainText('They no longer qualify');
  await expect(changed).toContainText('Changed');
  // Soft: the approved steps below still run when focus is lost.
  await expect.soft(cardHeading(organizer, "Bruno can't be added")).toBeFocused();
  await expect(approve).toHaveCount(0);
  await expect(button(organizer, 'Decline request from Bruno Salas')).toBeEnabled();
  await shot(organizer, 'lscRN-changed');

  // The next read keeps it: the card as it is on a later visit (frame f8w2vu).
  await organizer.reload();
  await expect(cardHeading(organizer, "Bruno can't be added")).toBeVisible();
  await expect(button(organizer, 'Decline request from Bruno Salas')).toBeEnabled();
  await shot(organizer, 'f8w2vu-cannot-add');
});
