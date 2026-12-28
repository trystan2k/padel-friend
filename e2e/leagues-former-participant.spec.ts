import { expect, test, type Page } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { day, leagueFixtures } from './leagues-fixtures';
import { en, fill, sql } from './matches-management-fixtures';

// PAF-173: a former community member reads, read-only, the League they actually played in.
// Real routes, sessions and RPCs (leave_community, close_league, result review); trusted SQL is
// used for setup and time anchors only. Assertions use the en locale strings and structure
// (roles, hrefs, focus, geometry), never screenshots.
const former = en.leagues.former;
const h = en.leagues.history;
const history = en.statistics.history;

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

let f: Awaited<ReturnType<typeof leagueFixtures>>;
let leagueId: string;
let proposalB: string;
const LEAGUE_NAME = 'Former Participant League';
// Deliberately short: stresses the 44px minimum width of the match-history League link.
const OPEN_NAME = 'Q3';
let openLeagueId: string;

// Seeding lives in beforeAll (not in a test) so it runs whenever ANY test of this file runs.
// Three members: the quartet plays and nobody else is on the roster, so no two rows tie.
test.beforeAll(async ({ browser }) => {
  test.setTimeout(420_000);
  f = await leagueFixtures(browser, { memberCount: 3, communityName: 'Former Club' });
  await seedFormerLeagues();
});
test.afterAll(async () => {
  test.setTimeout(120_000);
  await f?.cleanup();
});
test.beforeEach(() => {
  test.setTimeout(180_000);
});

// Quartet: creator + member 0 (team A) vs members 1 + 2 (team B). Member 2 leaves the community;
// member 0 stays; member 3 never played.
const players = () => [f.creator, f.members[0]!, f.members[1]!, f.members[2]!];
const FORMER = () => f.members[2]!;
const teams = () => ({
  team_a: [players()[0]!.id, players()[1]!.id],
  team_b: [players()[2]!.id, players()[3]!.id]
});

async function playedRankedEvent(name: string, league = leagueId) {
  const eventId = await f.publish(f.creator, {
    competition: 'ranked',
    leagueId: league,
    date: day(1),
    venue: `Former E2E ${name}`
  });
  for (const player of players().slice(1))
    await f.rpc(player, 'submit_match_registration', { p_match_event_id: eventId });
  await f.cutoff(eventId);
  await sql(`do $$ begin
    alter table public.match_events disable trigger match_event_immutable;
    alter table public.match_events disable trigger match_event_league_binding;
    update public.match_events set starts_at=now()-interval '3 hours',
      registration_cutoff_at=now()-interval '4 hours' where id='${eventId}';
    alter table public.match_events enable trigger match_event_league_binding;
    alter table public.match_events enable trigger match_event_immutable;
  end $$;`);
  return eventId;
}

async function submitGroup(
  eventId: string,
  sets: [number, number][],
  minutesAgo: number,
  groupTeams: ReturnType<typeof teams> = teams()
) {
  const played = new Date(Math.floor((Date.now() - minutesAgo * 60_000) / 1000) * 1000);
  const iso = played.toISOString().replace('.000Z', 'Z');
  await f.rpc(f.creator, 'submit_match_event_result', {
    p_match_event_id: eventId,
    p_group_number: 1,
    p_teams: groupTeams,
    p_sets: sets.map(([a, b], index) => ({
      position: index + 1,
      team_a_games: a,
      team_b_games: b,
      completed: true
    })),
    p_played_local: {
      local: iso.slice(0, 19).replace('T', ' '),
      offset_seconds: 0,
      instant: iso
    },
    p_court_label: 'Court 1',
    p_request_id: crypto.randomUUID()
  });
  const [row] = await sql(
    `select id::text from public.match_event_result_proposals where match_event_id='${eventId}' and group_number=1`
  );
  return String(row?.id);
}

async function approve(proposal: string, reviewer = players()[2]!) {
  await f.rpc(reviewer, 'review_match_event_result', {
    p_proposal_id: proposal,
    p_expected_version: 1,
    p_decision: 'approve',
    p_request_id: crypto.randomUUID()
  });
}

const detailPath = () => `/community/${f.community}/leagues/${leagueId}`;
async function visit(page: Page, path: string) {
  await page.goto(path);
  await waitForHydratedPage(page);
}
const leagueLink = (page: Page) =>
  page.getByRole('link', { name: fill(history.leagueLink, { name: LEAGUE_NAME }) });
/** A history row names its League to assistive technology only. */
const leagueRow = (page: Page) =>
  page.getByRole('link').filter({ hasText: fill(history.league, { name: LEAGUE_NAME }) });

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    // Denial journeys legitimately log failed resource loads.
    if (message.type() === 'error' && !/status of 4\d\d/.test(message.text()))
      errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Private community, a closed League with two published versions, an open League; the former player leaves. */
async function seedFormerLeagues() {
  leagueId = await f.createLeague(f.creator, {
    name: LEAGUE_NAME,
    endMode: 'manual',
    start: day(0),
    minimum: 1
  });
  await sql(`do $$ begin
    update public.leagues set start_at=now()-interval '10 days' where id='${leagueId}';
    alter table public.community_members disable trigger community_member_guard;
    update public.community_members set valid_from=now()-interval '10 days', activated_at=now()-interval '10 days'
      where community_id='${f.community}';
    alter table public.community_members enable trigger community_member_guard;
  end $$;`);
  const [league] = await sql(
    `select version, status::text as status from public.leagues where id='${leagueId}'`
  );
  if (league?.status !== 'active')
    await f.rpc(f.creator, 'activate_league', {
      p_league_id: leagueId,
      p_expected_version: league?.version
    });

  const win = await playedRankedEvent('win');
  await approve(
    await submitGroup(
      win,
      [
        [6, 4],
        [6, 3]
      ],
      90
    )
  );
  const draw = await playedRankedEvent('draw');
  proposalB = await submitGroup(
    draw,
    [
      [6, 4],
      [4, 6]
    ],
    45
  );
  const [current] = await sql(`select version from public.leagues where id='${leagueId}'`);
  await f.rpc(f.creator, 'close_league', {
    p_league_id: leagueId,
    p_expected_version: current?.version
  });
  // Late first confirmation publishes final version 2; version 1 stays inspectable.
  await approve(proposalB);
  const [counted] = await sql(
    `select count(*)::int as versions from public.league_standings_snapshots where league_id='${leagueId}'`
  );
  expect(counted?.versions).toBe(2);

  // An open (Active) League the former player also played: live standings with an earned row.
  // Its start is a fixed past instant so the rendered period never drifts between runs.
  openLeagueId = await f.createLeague(f.creator, {
    name: OPEN_NAME,
    endMode: 'manual',
    start: day(0),
    minimum: 1
  });
  await sql(`update public.leagues set start_at='2026-10-01T00:00:00Z' where id='${openLeagueId}'`);
  const [open] = await sql(
    `select version, status::text as status from public.leagues where id='${openLeagueId}'`
  );
  if (open?.status !== 'active')
    await f.rpc(f.creator, 'activate_league', {
      p_league_id: openLeagueId,
      p_expected_version: open?.version
    });
  await approve(
    await submitGroup(
      await playedRankedEvent('open', openLeagueId),
      [
        [6, 4],
        [6, 3]
      ],
      30
    )
  );
  // Standings ties are ordered by (random) user id, which would make the full-page baseline
  // flaky. A second match with different pairs and margin gives all four displayed rows distinct
  // records (host 2-0, Player 1 1-1 +1, Player 2 1-1 -1, Player 3 0-2), so the order is stable.
  await approve(
    await submitGroup(
      await playedRankedEvent('open two', openLeagueId),
      [
        [6, 4],
        [4, 6],
        [6, 3]
      ],
      20,
      {
        team_a: [players()[0]!.id, players()[2]!.id],
        team_b: [players()[1]!.id, players()[3]!.id]
      }
    ),
    players()[1]
  );
  const [live] = await sql(
    `select count(*)::int as n from public.league_player_counters where league_id='${openLeagueId}' and user_id='${FORMER().id}' and matches > 0`
  );
  expect(live?.n).toBe(1);

  await sql(`update public.communities set visibility='private' where id='${f.community}'`);
  await f.rpc(FORMER(), 'leave_community', { p_community_id: f.community });
  const [stillMember] = await sql(
    `select count(*)::int as n from public.community_members
       where community_id='${f.community}' and user_id='${FORMER().id}' and valid_until is null and status='active'`
  );
  expect(stillMember?.n).toBe(0);
}

test('former participant: Past to result to read-only League, back returns to history', async () => {
  const page = await f.page(FORMER());
  const errors = watchErrors(page);
  await visit(page, '/matches/past');
  await leagueRow(page).first().click();
  await expect(page).toHaveURL(/\/matches\/[^/]+\/groups\/[^/]+$/);
  await waitForHydratedPage(page);
  const link = leagueLink(page);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', detailPath());
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${detailPath()}$`));
  await waitForHydratedPage(page);

  await expect(page.getByRole('heading', { level: 1, name: LEAGUE_NAME })).toBeVisible();
  await expect(page.getByRole('heading', { name: former.title })).toBeVisible();
  await expect(page.getByText(former.body)).toBeVisible();
  // Read-only: no management actions, no community-level links.
  await expect(page.getByRole('button', { name: en.leagues.detail.close })).toHaveCount(0);
  await expect(page.getByRole('link', { name: en.statistics.community.open })).toHaveCount(0);
  await expect(page.getByRole('link', { name: h.previousLeagues })).toHaveCount(0);
  await expect(page.getByRole('link', { name: en.leagues.back })).toHaveCount(0);

  const back = page.getByRole('link', { name: former.back });
  await expect(back).toHaveAttribute('href', '/matches/past');
  await back.click();
  await expect(page).toHaveURL(/\/matches\/past$/);
  await waitForHydratedPage(page);
  await expect(leagueRow(page).first()).toBeVisible();
  expect(errors, 'browser console and hydration errors').toEqual([]);
});
