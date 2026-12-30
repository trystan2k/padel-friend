import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { testMailpitUrl } from './test-supabase-config';
import { waitForHydratedPage } from './auth-helpers';
import { day, leagueFixtures } from './leagues-fixtures';
import { en, organizerMenu } from './matches-management-fixtures';
import { fill, sql } from './matches-results-fixtures';

// PAF-11 Ranked acceptance (U5.1, AC2-AC8, AC10, AC13, AC15). Real routes/RPCs; trusted SQL is
// used for setup and time anchors only (past events/membership history), never to assert outcomes.
const m = en.matches;
const edit = m.management.edit;
const comp = en.matchCreate.competition;
const mc = en.matchCreate;
const MAILPIT_URL = testMailpitUrl();
const venue = (name: string) => `Ranked E2E ${name}`;

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

let f: Awaited<ReturnType<typeof leagueFixtures>>;
let spring: string;
let summer: string;
const addedEmails: string[] = [];

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  f = await leagueFixtures(browser, { memberCount: 8, communityName: 'Ranked Club' });
  // Upcoming League covering the default event day (+3): the only eligible League at first.
  spring = await f.createLeague(f.members[0]!, {
    name: 'Spring League',
    start: day(1),
    end: day(30)
  });
});
test.afterAll(async () => {
  test.setTimeout(120_000);
  // Events, rating evidence and profiles go in one transaction; see matches-provisional.spec.ts.
  await f?.cleanup();
  const ids = (email: string) => `(select id from auth.users where email='${email}')`;
  for (const email of addedEmails)
    await sql(`do $$ begin
      delete from public.match_player_add_recipient_sends where operation_id in (select id from public.match_player_add_operations where actor_id='${f.creator.id}');
      delete from public.match_player_add_throttle_hits where actor_id='${f.creator.id}';
      delete from public.match_player_add_actor_windows where actor_id='${f.creator.id}';
      delete from public.match_player_add_operations where actor_id='${f.creator.id}';
      alter table public.player_rating_initializations disable trigger player_rating_initializations_immutable;
      delete from public.player_rating_initializations where user_id in ${ids(email)};
      alter table public.player_rating_initializations enable trigger player_rating_initializations_immutable;
      alter table public.player_profiles disable trigger player_profile_provenance_guard;
      delete from public.player_profiles where user_id in ${ids(email)};
      alter table public.player_profiles enable trigger player_profile_provenance_guard;
      alter table public.community_members disable trigger community_member_guard;
      delete from public.community_members where user_id in ${ids(email)};
      alter table public.community_members enable trigger community_member_guard;
    end $$;`);
  for (const email of addedEmails)
    await sql(`do $$ begin delete from auth.users where email='${email}'; end $$;`);
});
test.beforeEach(() => {
  test.setTimeout(120_000);
});

/** A real, decodable 1x1 PNG, as in the wizard journeys of matches.spec.ts. */
const png = () =>
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );

async function startWizard(page: Page, options: { name: string; date?: string; time?: string }) {
  await page.goto('/matches/create');
  await waitForHydratedPage(page);
  await expect(page.getByRole('heading', { name: mc.title })).toBeVisible();
  await page.getByLabel(mc.fields.date).fill(options.date ?? day(3));
  await page.getByLabel(mc.fields.startTime).fill(options.time ?? '19:00');
  await page.getByRole('radio', { name: m.type.competitive, exact: true }).click();
  await page.getByLabel(mc.fields.venueName).fill(venue(options.name));
  await page
    .getByLabel(mc.fields.mapsUrl)
    .fill(`https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(options.name)}`);
  await page
    .getByLabel(mc.fields.photo)
    .setInputFiles({ name: 'venue.png', mimeType: 'image/png', buffer: png() });
  await expect(page.getByRole('button', { name: mc.photo.remove })).toBeVisible({
    timeout: 15_000
  });
}

const competition = (page: Page) => page.getByRole('group', { name: comp.legend });
const rankedSwitch = (page: Page) =>
  competition(page).getByRole('switch', { name: m.competition.ranked, exact: true });

async function continueToReview(page: Page) {
  await page.getByRole('button', { name: mc.next }).click();
  await expect(page.getByText(`· ${mc.steps.players}`)).toBeVisible();
  await page.getByRole('button', { name: mc.next }).click();
  await expect(page.getByText(`· ${mc.steps.teams}`)).toBeVisible();
  await page.getByRole('radio', { name: m.teamMode.POST_MATCH_TEAMS }).check();
  await page.getByRole('button', { name: mc.next }).click();
  await expect(page.getByRole('heading', { name: mc.readyTitle })).toBeVisible();
}

async function continueToReviewAndPublish(page: Page) {
  await continueToReview(page);
  await page.getByRole('button', { name: mc.publish }).click();
  // Publish navigation is the authoritative signal; the default 5s budget loses to saturated workers.
  await expect(page).toHaveURL(/\/matches$/, { timeout: 15_000 });
  await waitForHydratedPage(page);
}

async function eventIdByVenue(name: string) {
  const [row] = await sql(
    `select id::text, league_id::text from public.match_events where venue_name='${venue(name)}' and community_id='${f.community}'`
  );
  if (!row) throw new Error(`Event ${name} was not published`);
  return {
    id: typeof row.id === 'string' ? row.id : '',
    league_id: typeof row.league_id === 'string' ? row.league_id : null
  };
}

async function openEdit(page: Page) {
  await page.getByRole('button', { name: m.management.edit.title, exact: true }).click();
  // The edit flow is a page: its scope is the page main.
  const editPage = page.locator('main');
  await expect(editPage.getByRole('heading', { name: edit.title, exact: true })).toBeVisible();
  return editPage;
}

test('Competitive event defaults to Ranked in the one eligible Upcoming League (AC2)', async () => {
  const page = await f.page(f.creator);
  await startWizard(page, { name: 'default' });
  await expect(competition(page)).toBeVisible();
  await expect(rankedSwitch(page)).toBeChecked();
  const select = competition(page).getByRole('combobox', { name: comp.league, exact: true });
  await expect(select).toHaveValue(spring);
  await expect(competition(page)).toContainText(comp.guidance.defaultOne);
  await expect(competition(page)).toContainText(comp.members);
  await continueToReviewAndPublish(page);

  const published = await eventIdByVenue('default');
  expect(published.league_id).toBe(spring);
  await page.goto(`/matches/${published.id}`);
  await waitForHydratedPage(page);
  // The publisher's group is filling, so the pill says that; the hero names the League.
  await expect(page.getByText(/Spring League/).first()).toBeVisible();
});

async function mailpitJson(response: Awaited<ReturnType<APIRequestContext['get']>>) {
  const body: unknown = await response.json();
  if (typeof body !== 'object' || body === null) throw new Error('Unexpected Mailpit response');
  return Object.fromEntries(Object.entries(body));
}

async function invitationLink(request: APIRequestContext, email: string) {
  const query = encodeURIComponent(`to:"${email}"`);
  const found = async () => {
    const messages = (
      await mailpitJson(await request.get(`${MAILPIT_URL}/api/v1/search?query=${query}`))
    ).messages;
    if (!Array.isArray(messages)) throw new Error('Unexpected Mailpit search response');
    return messages;
  };
  await expect.poll(async () => (await found()).length).toBe(1);
  const messages = await found();
  const message = await request.get(
    `${MAILPIT_URL}/api/v1/message/${String(Reflect.get(messages[0], 'ID'))}`
  );
  const html = (await mailpitJson(message)).HTML;
  if (typeof html !== 'string') throw new Error('Unexpected Mailpit message response');
  const links = [...html.matchAll(/href="([^"]+)"/g)]
    .map((match) => match[1]!.replaceAll('&amp;', '&'))
    .filter((link) => link.includes('token_hash='));
  expect(links).toHaveLength(1);
  return links[0]!;
}

test('provisional player joins a Ranked event, is carried on League change and keeps counters across claim (AC10, AC13, AC15)', async ({
  browser,
  request
}) => {
  test.setTimeout(240_000);
  summer = await f.createLeague(f.members[0]!, {
    name: 'Summer League',
    start: day(2),
    end: day(20)
  });
  const eventId = await f.publish(f.creator, {
    competition: 'ranked',
    leagueId: spring,
    venue: venue('provisional')
  });
  for (const player of f.members.slice(0, 2))
    await f.rpc(player, 'submit_match_registration', { p_match_event_id: eventId });

  // Organizer adds a provisional player to the Ranked event through the real dialog.
  const email = `ranked-prov-${crypto.randomUUID()}@test.local`;
  addedEmails.push(email);
  const organizer = await f.page(f.creator);
  await f.open(organizer, eventId);
  await organizerMenu(organizer, m.addPlayer.action);
  const add = organizer.getByRole('dialog', { name: m.addPlayer.title });
  await add.getByLabel(m.addPlayer.nameLabel).fill('Carla Convidada');
  await add.getByLabel(m.addPlayer.emailLabel).fill(email);
  await add.getByRole('slider').fill('3.5');
  await add.getByRole('button', { name: m.addPlayer.submit, exact: true }).click();
  await expect(add).toHaveCount(0);
  // Under 5-worker load the add RPC + roster refetch can outlast the default 5s expect timeout.
  await expect(
    organizer.getByText(fill(m.addPlayer.success, { name: 'Carla Convidada' }), { exact: true })
  ).toBeVisible({ timeout: 20_000 });
  // The add hook swallows a failed router.invalidate(), so the toast can outlive a stale roster under
  // load: the DB row is authoritative, so reload until the committed roster renders the badge.
  await expect(async () => {
    // The badge is on the Players page.
    await organizer.goto(`/matches/${eventId}/players`);
    await waitForHydratedPage(organizer);
    await expect(organizer.getByText(en.player.provisional.badge, { exact: true })).toHaveCount(1, {
      timeout: 3_000
    });
  }).toPass({ timeout: 30_000 });
  const [provisional] = await sql(
    `select r.user_id::text as id, r.lifecycle::text, p.is_provisional::text as provisional,
            (select league_id::text from public.match_events where id='${eventId}') as league
       from public.match_event_registrations r join public.player_profiles p on p.user_id=r.user_id
      where r.match_event_id='${eventId}' and p.display_name='Carla Convidada'`
  );
  expect(provisional).toMatchObject({ lifecycle: 'accepted', provisional: 'true', league: spring });
  const userId = String(provisional?.id);

  // Provisional member shows in the League participants with the badge and zero counters.
  const leagueUrl = `/community/${f.community}/leagues/${spring}`;
  // The full statistics table lives in a collapsed "All statistics" disclosure.
  const participant = async (page: Page, name: string) => {
    const table = page.getByRole('region', { name: en.leagues.standings.tableLabel });
    if (!(await table.isVisible()))
      await page.getByText(en.leagues.standings.allStats, { exact: true }).click();
    await expect(table).toBeVisible();
    return table.getByRole('row').filter({ hasText: name });
  };
  await organizer.goto(leagueUrl);
  await waitForHydratedPage(organizer);
  const entry = await participant(organizer, 'Carla Convidada');
  await expect(entry).toContainText(en.player.provisional.badge);
  await expect(entry.getByRole('cell').nth(1)).toHaveText('0');

  // League change is a major edit: registered players must reconfirm, the provisional one is
  // carried over automatically (both generations advance together, nobody blocked).
  await f.open(organizer, eventId);
  const dialog = await openEdit(organizer);
  await dialog.getByRole('combobox', { name: comp.league, exact: true }).selectOption(summer);
  await dialog.getByRole('button', { name: edit.save, exact: true }).click();
  await expect(dialog.getByRole('button', { name: edit.save, exact: true })).toBeDisabled();
  // The disabled save button means the save is still in flight: wait for the committed state, then
  // assert it exactly as before.
  await expect
    .poll(async () => (await f.eventRow(eventId))?.league_id, { timeout: 10_000 })
    .toBe(summer);
  let rows: Awaited<ReturnType<typeof f.registrations>> = [];
  await expect
    .poll(
      async () => {
        rows = await f.registrations(eventId);
        const carriedRow = rows.find((row) => row.user_id === userId);
        const others = rows.filter((row) => row.user_id !== userId);
        return (
          carriedRow?.required_generation === carriedRow?.confirmed_generation &&
          others.length === 3 &&
          others.every((row) => row.required_generation !== row.confirmed_generation)
        );
      },
      { timeout: 10_000 }
    )
    .toBe(true);
  const carried = rows.find((row) => row.user_id === userId)!;
  expect(carried.required_generation).toBe(carried.confirmed_generation);
  expect(carried.participation_status).not.toBeNull();
  const registered = rows.filter((row) => row.user_id !== userId);
  expect(registered).toHaveLength(3);
  for (const row of registered) expect(row.required_generation).not.toBe(row.confirmed_generation);

  // Verified claim through the real invitation link: same identity, badge gone, counters stable,
  // and the claim adds no consent debt.
  const link = await invitationLink(request, email);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block'
  });
  try {
    const player = await context.newPage();
    await player.goto(link);
    await expect(player).toHaveURL(/\/auth\/confirm-invite$/);
    await waitForHydratedPage(player);
    await player.getByRole('button', { name: en.auth.inviteConfirm, exact: true }).click();
    await expect(player).toHaveURL(/\/onboarding\?next=/);
    await waitForHydratedPage(player);
    await player.getByLabel(en.onboarding.name).fill('Carla Reclamada');
    await player
      .getByRole('group', { name: en.onboarding.side })
      .getByRole('radio', { name: en.onboarding.sideLeftShort })
      .check();
    await player.getByRole('button', { name: en.auth.claim.submit }).click();
    await expect(
      player.getByRole('heading', { level: 1, name: en.auth.claim.passwordTitle })
    ).toBeVisible();
    const password = 'Claim-pass-9!';
    await player.getByLabel(en.auth.resetNewPasswordLabel, { exact: true }).fill(password);
    await player.getByLabel(en.auth.resetConfirmPasswordLabel, { exact: true }).fill(password);
    await player.getByRole('button', { name: en.auth.resetSubmit }).click();
    await expect(player).toHaveURL(new RegExp(`/matches/${eventId}$`));
  } finally {
    await context.close();
  }
  const afterClaim = (await f.registrations(eventId)).find((row) => row.user_id === userId)!;
  expect(afterClaim).toEqual(carried);
  await organizer.goto(`/community/${f.community}/leagues/${summer}`);
  await waitForHydratedPage(organizer);
  const claimed = await participant(organizer, 'Carla Reclamada');
  await expect(claimed).toBeVisible();
  await expect(claimed).not.toContainText(en.player.provisional.badge);
  await expect(claimed.getByRole('cell').nth(1)).toHaveText('0');
});
