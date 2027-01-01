import { expect, test, type Page } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { en, fill, fixtures, organizerMenu, sql } from './matches-management-fixtures';
import { assertChipsStepAside, assertNoUaFieldsetBorders } from './route-chrome';

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
let f: Awaited<ReturnType<typeof fixtures>>;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  f = await fixtures(browser);
});
test.afterAll(async () => {
  test.setTimeout(120_000);
  await f?.cleanup();
});
test.beforeEach(() => {
  test.setTimeout(90_000);
});
const m = en.matches.management;
const r = en.matches.reconfirmation;
const invitation = en.matches.invitations;
const pairs = en.matches.pairs;

async function roster(id: string) {
  return sql(
    `select id::text,user_id::text,accepted_order::text,lifecycle::text,participation_status::text from public.match_event_registrations where match_event_id='${id}' order by accepted_order`
  );
}
async function edit(page: Page) {
  await page.getByRole('button', { name: m.edit.title, exact: true }).click();
  // The edit flow is a page: its scope is the page main.
  const editPage = page.locator('main');
  await expect(editPage.getByRole('heading', { name: m.edit.title, exact: true })).toBeVisible();
  return editPage;
}
async function reconfirm(page: Page) {
  await page.getByRole('button', { name: r.reviewTerms, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: r.confirm, exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

// First in the file: Home shows the nearest match, so no other event may exist yet.
test('organizer sets pairs and a player sees the court on Home', async () => {
  const id = await f.event(4, [], null, { team_assignment_mode: 'PREDEFINED_TEAMS' });
  const organizerPage = await f.page(f.creator);
  await f.open(organizerPage, id);
  await organizerPage.getByRole('button', { name: pairs.set, exact: true }).click();
  const sheet = organizerPage.getByRole('dialog', { name: pairs.sheetTitle });
  await sheet.getByRole('radio').nth(1).click();
  await sheet.getByRole('button', { name: pairs.save, exact: true }).click();
  await expect(organizerPage.getByRole('dialog')).toHaveCount(0, { timeout: 15_000 });
  await expect(
    organizerPage.getByRole('button', { name: pairs.change, exact: true })
  ).toBeVisible();

  const player = f.members[0]!;
  const playerPage = await f.page(player);
  const card = playerPage.getByRole('article');
  // The organizer and the second member against this player and the third one.
  await expect(card.getByRole('list', { name: en.home.nextMatch.yourSide })).toContainText(
    f.members[2]!.name
  );
  await expect(card.getByRole('list', { name: en.home.nextMatch.otherSide })).toContainText(
    f.creator.name
  );
});

test('invite acceptance joins ordinary FIFO as Reserve', async () => {
  const invitee = f.members[5]!;
  const fullInvitee = f.members[8]!;
  const id = await f.event(6, [invitee, fullInvitee], 8);
  const page = await f.page(invitee);
  await f.notice(page, invitee, 'match_event_invitation', id);
  expect(await roster(id)).toHaveLength(6); // Two pending invites reserve nothing.
  // The invitation says what a yes gives, and both answers are above the fold (frame Fyhbv).
  await expect(page.getByRole('region', { name: invitation.title })).toContainText(
    invitation.place.onePlace
  );
  for (const name of [invitation.accept, invitation.declineShort]) {
    await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole('button', { name: invitation.accept, exact: true }).click();
  // Post-mutation refetch UI flip; see the transfer race note below: refetch cadence is slower under full-suite load.
  // The second group still waits for one player: nothing is confirmed yet.
  await expect(page.getByRole('region', { name: invitation.title })).toContainText(
    fill(invitation.filling_one, { count: 1 }),
    { timeout: 15_000 }
  );
  const rows = await roster(id);
  expect(rows.find((row) => row.user_id === invitee.id)).toMatchObject({
    accepted_order: '7',
    participation_status: 'reserve'
  });
  // Seventh accepted: drawn in the filling second group.
  await expect(
    page.getByRole('list', { name: fill(en.matches.detail.groupPlayers, { number: 2 }) })
  ).toContainText(en.home.nextMatch.you, { timeout: 15_000 });
  const creatorPage = await f.page(f.creator);
  await f.notice(creatorPage, f.creator, 'match_invitation_accepted', id);
  await f.rpc(f.members[6]!, 'submit_match_registration', { p_match_event_id: id });
  await page.reload();
  await waitForHydratedPage(page);
  await expect(page.getByRole('region', { name: invitation.title })).toContainText(
    invitation.confirmed
  );
  await expect(page.getByText(invitation.pill.in, { exact: true })).toBeVisible();
  expect((await roster(id)).filter((row) => row.participation_status === 'playing')).toHaveLength(
    8
  );
  // Capacity is consumed by acceptance, not invitation. A full match offers the last invitee no
  // Accept and leaves the invitation pending, with no phantom accepted ordinal/attempt.
  const fullPage = await f.page(fullInvitee);
  await f.open(fullPage, id);
  await expect(fullPage.getByRole('region', { name: invitation.title })).toContainText(
    invitation.place.full
  );
  await expect(
    fullPage.getByRole('button', { name: invitation.declineShort, exact: true })
  ).toBeVisible();
  await expect(fullPage.getByRole('button', { name: invitation.accept, exact: true })).toHaveCount(
    0
  );
  expect(await roster(id)).toHaveLength(8);
  expect(
    await sql(
      `select status::text from public.match_event_invites where match_event_id='${id}' and invitee_user_id='${fullInvitee.id}'`
    )
  ).toEqual([{ status: 'pending' }]);
  expect(
    await sql(
      `select id from public.match_event_registration_attempts where match_event_id='${id}' and user_id='${fullInvitee.id}'`
    )
  ).toEqual([]);
});

test('creator removal promotes earliest Reserve with audited reason', async () => {
  const id = await f.event();
  const target = f.members[0]!;
  const reserve = f.members[7]!;
  const before = await roster(id);
  const page = await f.page(f.creator);
  await page.goto(`/matches/${id}/players`);
  await waitForHydratedPage(page);
  await page
    .getByRole('button', { name: fill(m.participantActions, { name: target.name }) })
    .click();
  await page.getByRole('menuitem', { name: m.remove, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: m.remove, exact: true })).toBeDisabled();
  const reason = 'Unavailable for the agreed court booking';
  await dialog.getByLabel(m.reason, { exact: true }).fill(reason);
  await dialog.getByRole('button', { name: m.remove, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const after = await roster(id);
  expect(after.find((row) => row.user_id === target.id)).toMatchObject({
    lifecycle: 'removed_by_creator',
    participation_status: null
  });
  expect(after.find((row) => row.user_id === reserve.id)).toMatchObject({
    accepted_order: '9',
    participation_status: 'playing'
  });
  expect(
    after.map(({ id: registrationId, user_id, accepted_order }) => ({
      id: registrationId,
      user_id,
      accepted_order
    }))
  ).toEqual(
    before.map(({ id: registrationId, user_id, accepted_order }) => ({
      id: registrationId,
      user_id,
      accepted_order
    }))
  );
  expect(
    await sql(
      `select reason,actor_id::text,target_user_id::text from public.match_event_audit_log where match_event_id='${id}' and action='remove'`
    )
  ).toEqual([{ reason, actor_id: f.creator.id, target_user_id: target.id }]);
  const targetPage = await f.page(target);
  await f.notice(targetPage, target, 'match_registration_removed', id);
  await expect(
    targetPage.getByText(fill(m.removalReason, { reason }), { exact: true })
  ).toBeVisible();
  await expect(
    targetPage.getByRole('heading', { name: en.matchRegistration.place.removedTitle })
  ).toBeVisible();
  const reservePage = await f.page(reserve);
  await f.open(reservePage, id);
  await reservePage.reload();
  await waitForHydratedPage(reservePage);
  await expect(
    reservePage.getByRole('heading', {
      name: fill(en.matchRegistration.place.inGroupTitle, { group: 2 })
    })
  ).toBeVisible();
  const otherPage = await f.page(f.members[2]!);
  const response = await otherPage.goto(`/matches/${id}`);
  await waitForHydratedPage(otherPage);
  const body = await response!.text();
  // Public roster is names/levels only; never target user/registration/attempt IDs.
  for (const row of before) {
    if (row.user_id === f.members[2]!.id || row.user_id === f.creator.id) continue;
    expect(body).not.toContain(String(row.user_id));
    expect(body).not.toContain(String(row.id));
  }
  expect(body).not.toContain(await f.attempt(id, target));
  expect(body).not.toContain(reason);
  await otherPage.goto(`/matches/${id}/players`);
  await waitForHydratedPage(otherPage);
  await expect(
    otherPage.getByRole('button', { name: fill(m.participantActions, { name: target.name }) })
  ).toHaveCount(0);
});

test('major change requires consent and excludes unreconfirmed at cutoff', async () => {
  const id = await f.event();
  const excluded = f.members[7]!;
  const creatorPage = await f.page(f.creator);
  await f.open(creatorPage, id);
  const dialog = await edit(creatorPage);
  await assertChipsStepAside(creatorPage, 'edit match');
  await assertNoUaFieldsetBorders(creatorPage, 'edit match');
  await dialog
    .getByRole('combobox', { name: en.matchCreate.fields.type, exact: true })
    .selectOption('competitive');
  await dialog.getByRole('button', { name: m.edit.save, exact: true }).click();
  await expect(dialog.getByRole('button', { name: m.edit.save, exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: m.cancel, exact: true }).click();
  await expect(creatorPage.getByRole('heading', { name: r.title })).toBeVisible();
  const required = await roster(id);
  expect(required.every((row) => row.participation_status === null)).toBe(true);
  // Explicit browser consent from every remaining player, including editing creator.
  for (const actor of [f.creator, ...f.members.slice(0, 7)]) {
    const page = actor === f.creator ? creatorPage : await f.page(actor);
    await f.open(page, id);
    await reconfirm(page);
  }
  const excludedPage = await f.page(excluded);
  await f.open(excludedPage, id);
  await expect(
    excludedPage.getByRole('button', { name: r.reviewTerms, exact: true })
  ).toBeEnabled();
  expect(
    (await roster(id)).find((row) => row.user_id === excluded.id)?.participation_status
  ).toBeNull();
  await f.cutoff(id);
  await f.notice(excludedPage, excluded, 'match_reconfirmation_expired', id);
  await expect.soft(excludedPage.getByText(r.excluded, { exact: true })).toBeVisible();
  await creatorPage.reload();
  await waitForHydratedPage(creatorPage);
  await expect(creatorPage.getByRole('heading', { name: r.title })).toHaveCount(0);
  const final = await roster(id);
  expect(final.filter((row) => row.participation_status === 'playing')).toHaveLength(8);
  expect(final.find((row) => row.user_id === excluded.id)).toMatchObject({
    lifecycle: 'expired',
    participation_status: null
  });
  const detail = await f.rpc(f.creator, 'get_match_event', { p_event_id: id });
  expect(Array.isArray(detail) ? detail[0] : detail).toMatchObject({
    playing_count: 8,
    group_count: 2,
    reconfirmation_required_count: 0
  });
});

test('cancellation notification opens safe cancelled match', async () => {
  const invitee = f.members[8]!;
  const accepted = f.members[0]!;
  const id = await f.event(4, [invitee]);
  await f.rpc(f.guest, 'submit_match_registration', { p_match_event_id: id });
  const page = await f.page(f.creator);
  await f.open(page, id);
  // Capture a real shipped server-action request; replay it directly after
  // cancellation to prove server enforcement independently from hidden controls.
  const editor = await edit(page);
  await editor
    .getByLabel(en.matchCreate.fields.venueName, { exact: true })
    .fill('Updated management court');
  const actionResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).origin === 'http://127.0.0.1:4173'
  );
  await editor.getByRole('button', { name: m.edit.save, exact: true }).click();
  const original = (await actionResponse).request();
  await expect(editor.getByRole('button', { name: m.edit.save, exact: true })).toBeDisabled();
  await editor.getByRole('button', { name: m.cancel, exact: true }).click();
  // The captured edit is setup for the direct-action security probe. Reload
  // its authoritative version before opening a separate cancellation intent;
  // a temporarily disabled Save button is not proof of loader invalidation.
  await f.open(page, id);
  await organizerMenu(page, m.cancelMatch);
  const cancel = page.getByRole('dialog');
  await cancel.getByLabel(m.cancelReason, { exact: true }).fill('Court closed by venue');
  await cancel.getByRole('button', { name: m.cancelMatch, exact: true }).click();
  await expect(cancel).toHaveCount(0);
  for (const actor of [invitee, f.guest, accepted]) {
    const recipientPage = await f.page(actor);
    await f.notice(recipientPage, actor, 'match_event_cancelled', id);
    await expect(
      recipientPage.getByText(m.unavailable.cancelled, { exact: true }).first()
    ).toBeVisible();
    for (const label of [
      invitation.accept,
      invitation.declineShort,
      m.leave,
      m.edit.title,
      m.actions,
      r.reviewTerms,
      en.matchRegistration.join.button,
      en.matchRegistration.join.requestButton
    ]) {
      await expect(recipientPage.getByRole('button', { name: label, exact: true })).toHaveCount(0);
    }
  }
  const forged = await page.request.fetch(original);
  expect(await forged.text()).toContain('cancelled');
  expect(
    await sql(`select version::text,status,venue_name from public.match_events where id='${id}'`)
  ).toEqual([{ version: '3', status: 'cancelled', venue_name: 'Updated management court' }]);
});

test('organizer can leave without transferring then transfer to Reserve', async () => {
  const id = await f.event(10);
  const target = f.members[8]!;
  const page = await f.page(f.creator);
  await f.open(page, id);
  await page.getByRole('button', { name: m.leave, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: m.confirm, exact: true }).click();
  // Dialog closes only after the mutation lands; convergence budget per the transfer race note below.
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 15_000 });
  // Post-mutation refetch UI flip; see the transfer race note below: refetch cadence is slower under full-suite load.
  await expect(page.getByText(m.organizerOnly, { exact: true })).toBeVisible({ timeout: 15_000 });
  expect(await sql(`select created_by::text from public.match_events where id='${id}'`)).toEqual([
    { created_by: f.creator.id }
  ]);
  expect((await roster(id)).find((row) => row.user_id === target.id)?.participation_status).toBe(
    'reserve'
  );
  await organizerMenu(page, m.transfer);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(m.newOrganizer, { exact: true }).selectOption(target.id);
  await dialog.getByRole('button', { name: m.transfer, exact: true }).click();
  // Dialog closes only after the transfer mutation lands; see the race note below.
  await expect(dialog).toHaveCount(0, { timeout: 15_000 });
  // transfer -> permission refetch -> edit hidden; refetch cadence is slower under full-suite load.
  await expect(page.getByRole('button', { name: m.edit.title, exact: true })).toHaveCount(0, {
    timeout: 15_000
  });
  const targetPage = await f.page(target);
  await f.open(targetPage, id);
  await expect(targetPage.getByRole('button', { name: m.edit.title, exact: true })).toBeEnabled();
  expect(await sql(`select created_by::text from public.match_events where id='${id}'`)).toEqual([
    { created_by: target.id }
  ]);
});
