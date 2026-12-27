import { toClientError } from '../../lib/client-error.server';
import { decodeLeagueList } from '../leagues/league-decoders';
import { decodeLeagueStandings } from '../leagues/league-standings-decoders';
import { decodeMatchCreationOptions, decodeMatchRpcListRows } from '../matches/match-decoders';
import { parseMatchRoster, parseMyMatchRegistration } from '../matches/match-registration-model';
import { parseResultProposals, type ResultProposal } from '../matches/match-result-model';
import type { MatchEventRpcListRow } from '../matches/match-contracts';
import type { PlayerClient } from '../player/player.server';
import { readRatingHistory } from '../player/rating.server';
import { readPlayerRankHistory } from '../statistics/statistics-player.server';
import type { PlayerRankHistoryPage } from '../statistics/statistics-player-contracts';
import type {
  HomeActions,
  HomeActivity,
  HomeCommunity,
  HomeData,
  HomeLeagueRank,
  HomeLeagueRow,
  HomeLineUp,
  HomeMatches,
  HomeOpenMatches,
  HomePlace,
  HomeRanking,
  HomeSection,
  HomeSkillRank
} from './home-contracts';
import {
  HOME_ACTIVITY_LIMIT,
  HOME_AVAILABLE_LIMIT,
  HOME_LEAGUE_TOP,
  HOME_PLACES_LIMIT,
  deriveActions,
  isResultReviewCandidate,
  lineUpOf,
  mergeActivity,
  openPlacesOf,
  pickNearestUpcoming,
  rankMovement,
  resolveSelection,
  skillRankOf,
  sortCommunities,
  toMatchCard,
  toNextMatch
} from './home-model';

const MEMBERSHIP_PAGE = 50;
const MEMBERSHIP_MAX_PAGES = 10;
const LIST_LIMIT = 20;
const EVENT_PAGE = 50;
const EVENT_MAX_PAGES = 4;
const REQUEST_BATCH = 10;
const PLACES_MAX_PAGES = 3;
const RANK_HISTORY_LIMIT = 20;

type ErrorLike = { message?: string; code?: string; status?: number } | null;

/** An expired or invalid session invalidates the whole private view instead of one section. */
function assertSession(error: ErrorLike): void {
  if (!error) return;
  if (error.code === 'PGRST301' || error.status === 401 || /jwt/i.test(error.message ?? ''))
    throw new Error('UNAUTHENTICATED');
}

function isSessionLoss(error: unknown): error is Error {
  return error instanceof Error && error.message === 'UNAUTHENTICATED';
}

/** Section boundary: ordinary failures become `error`; authentication failures propagate. */
async function guard<T>(read: () => Promise<HomeSection<T>>): Promise<HomeSection<T>> {
  try {
    return await read();
  } catch (error) {
    if (isSessionLoss(error)) throw toClientError(error);
    return { status: 'error' };
  }
}

/** Every active membership, read in stable id-ordered pages; exceeding the page bound fails loudly. */
async function readMembershipIds(client: PlayerClient, userId: string, asOf: string) {
  const ids: string[] = [];
  for (let page = 0; page < MEMBERSHIP_MAX_PAGES; page += 1) {
    const from = page * MEMBERSHIP_PAGE;
    const { data, error } = await client
      .from('community_members')
      .select('community_id')
      .eq('user_id', userId)
      .eq('status', 'active')
      .is('valid_until', null)
      .lte('valid_from', asOf)
      .order('community_id')
      .range(from, from + MEMBERSHIP_PAGE - 1);
    assertSession(error);
    if (error) throw new Error('HOME_MEMBERSHIPS_UNAVAILABLE');
    const rows = data ?? [];
    ids.push(...rows.map(({ community_id }) => community_id));
    if (rows.length < MEMBERSHIP_PAGE) return ids;
  }
  throw new Error('HOME_MEMBERSHIPS_UNAVAILABLE');
}

async function readMemberships(client: PlayerClient, userId: string, asOf: string) {
  const ids = await readMembershipIds(client, userId, asOf);
  const chunks: string[][] = [];
  for (let at = 0; at < ids.length; at += MEMBERSHIP_PAGE)
    chunks.push(ids.slice(at, at + MEMBERSHIP_PAGE));
  const found = await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await client.from('communities').select('id,name').in('id', chunk);
      assertSession(error);
      if (error) throw new Error('HOME_MEMBERSHIPS_UNAVAILABLE');
      return data ?? [];
    })
  );
  return sortCommunities(found.flat());
}

async function readEvents(
  client: PlayerClient,
  entry: 'available' | 'my' | 'past',
  communityId: string,
  limit: number,
  asOf: string,
  cursor = ''
): Promise<MatchEventRpcListRow[]> {
  const { data, error } = await client.rpc('list_match_events', {
    p_entry: entry,
    p_community_id: communityId,
    p_cursor: cursor,
    p_limit: limit,
    p_as_of: asOf
  });
  assertSession(error);
  if (error) throw new Error('HOME_MATCHES_UNAVAILABLE');
  return decodeMatchRpcListRows(data);
}

type UpcomingEvents = { rows: MatchEventRpcListRow[]; exhaustive: boolean };

/**
 * The caller's upcoming events in start order, read in cursor pages up to a bound. Eligibility
 * (open, not cancelled) is applied by the consumers over every page read, never after a first
 * page cap. `exhaustive` is false when the bound was hit and later events were not read.
 */
async function readUpcoming(
  client: PlayerClient,
  communityId: string,
  asOf: string
): Promise<UpcomingEvents> {
  const rows: MatchEventRpcListRow[] = [];
  let cursor = '';
  for (let page = 0; page < EVENT_MAX_PAGES; page += 1) {
    const batch = await readEvents(client, 'my', communityId, EVENT_PAGE, asOf, cursor);
    rows.push(...batch);
    const last = batch.at(-1);
    if (batch.length < EVENT_PAGE || !last) return { rows, exhaustive: true };
    cursor = last.cursor;
  }
  return { rows, exhaustive: false };
}

/** A failure marks only the line-up unavailable; the match itself stays. */
async function readLineUp(client: PlayerClient, eventId: string): Promise<HomeLineUp> {
  const input = { p_match_event_id: eventId };
  const [roster, own] = await Promise.all([
    client.rpc('list_match_event_registrations', input),
    client.rpc('get_my_match_registration', input)
  ]);
  assertSession(roster.error);
  assertSession(own.error);
  return lineUpOf(
    roster.error ? null : parseMatchRoster(roster.data),
    own.error ? null : parseMyMatchRegistration(own.data)
  );
}

/**
 * Joinable matches in start order. Pages past ineligible events up to a bound, so eligible ones
 * are not hidden behind them and the matches with a free place can be counted.
 */
async function readPlaces(
  client: PlayerClient,
  communityId: string,
  asOf: string,
  firstPage: Promise<MatchEventRpcListRow[]>
): Promise<{ places: HomePlace[]; open: HomeOpenMatches }> {
  const hasPlace = ({ places_left }: HomePlace) => (places_left ?? 0) > 0;
  let batch = await firstPage;
  const found = openPlacesOf(batch);
  let exact = batch.length < LIST_LIMIT;
  for (let page = 1; page < PLACES_MAX_PAGES && !exact; page += 1) {
    try {
      const cursor = batch.at(-1)?.cursor;
      batch = await readEvents(client, 'available', communityId, LIST_LIMIT, asOf, cursor);
    } catch (error) {
      // A full list survives a failed later page; only the count loses its precision.
      // guard-allow: raw-throw the section guard maps it with toClientError
      if (found.filter(hasPlace).length < HOME_PLACES_LIMIT || isSessionLoss(error)) throw error;
      break;
    }
    found.push(...openPlacesOf(batch));
    exact = batch.length < LIST_LIMIT;
  }
  // Reserve-only matches are still listed, with their date, but never hide one with a free place.
  const withPlace = found.filter(hasPlace);
  const places = [...withPlace, ...found.filter((place) => !hasPlace(place))];
  return {
    places: places.slice(0, HOME_PLACES_LIMIT),
    open: { count: withPlace.length, exact }
  };
}

/** `communities.settings` has no browser grant; the match creation options carry the zone. */
async function readTimezone(client: PlayerClient, communityId: string): Promise<string | null> {
  const { data, error } = await client.rpc('get_match_creation_options', {
    p_community_id: communityId
  });
  assertSession(error);
  if (error) return null;
  try {
    const { communities } = decodeMatchCreationOptions(data);
    return communities.find(({ id }) => id === communityId)?.timezone ?? null;
  } catch {
    return null;
  }
}

/** The zone of Home's default community; a failure is an unknown zone, not an error. */
export async function readSelectedTimezone(
  client: PlayerClient,
  userId: string
): Promise<string | null> {
  try {
    const communities = await readMemberships(client, userId, new Date().toISOString());
    const { selectedId } = resolveSelection(communities, null);
    return selectedId === null ? null : await readTimezone(client, selectedId);
  } catch (error) {
    if (isSessionLoss(error)) throw toClientError(error);
    return null;
  }
}

/** Public communities only: a private one has no row, so its member count stays unknown. */
async function readMemberCount(client: PlayerClient, communityId: string): Promise<number | null> {
  const { data, error } = await client
    .rpc('public_community_discovery')
    .eq('id', communityId)
    .maybeSingle();
  assertSession(error);
  return error || typeof data?.member_count !== 'number' ? null : data.member_count;
}

async function readUnread(client: PlayerClient): Promise<number | null> {
  const { data, error } = await client.rpc('count_my_unread_notifications');
  assertSession(error);
  return error || typeof data !== 'number' ? null : data;
}

async function readRatingActivity(client: PlayerClient) {
  const result = await readRatingHistory(client, { limit: HOME_ACTIVITY_LIMIT });
  if (result.status === 'error') {
    if (result.code === 'unauthenticated') throw new Error('UNAUTHENTICATED');
    throw new Error('HOME_ACTIVITY_UNAVAILABLE');
  }
  return result.value.items;
}

async function readRankPage(
  client: PlayerClient,
  userId: string,
  communityId: string
): Promise<PlayerRankHistoryPage> {
  const result = await readPlayerRankHistory(client, {
    playerId: userId,
    communityId,
    limit: RANK_HISTORY_LIMIT
  });
  if (result.status === 'error') {
    if (result.code === 'STATISTICS_UNAUTHENTICATED') throw new Error('UNAUTHENTICATED');
    throw new Error('HOME_RANK_UNAVAILABLE');
  }
  return result.value;
}

async function readLeagueRank(
  client: PlayerClient,
  userId: string,
  communityId: string,
  rank: Promise<PlayerRankHistoryPage>
): Promise<HomeSection<HomeLeagueRank>> {
  const { data, error } = await client.rpc('list_leagues', { p_community_id: communityId });
  assertSession(error);
  if (error) throw new Error('HOME_LEAGUE_UNAVAILABLE');
  const list = decodeLeagueList(data);
  const active = list.leagues
    .filter(({ status }) => status === 'active')
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at) || (a.id < b.id ? -1 : 1));
  const league = active[0];
  if (!league) return { status: 'empty' };
  const { data: standingsData, error: standingsError } = await client.rpc('get_league_standings', {
    p_league_id: league.id
  });
  assertSession(standingsError);
  if (standingsError) throw new Error('HOME_LEAGUE_UNAVAILABLE');
  const standings = decodeLeagueStandings(standingsData);
  const row = (entry: (typeof standings.entries)[number]): HomeLeagueRow => ({
    display_name: entry.display_name,
    position: entry.position,
    wins: entry.wins,
    losses: entry.losses,
    isSelf: entry.user_id === userId
  });
  const self = standings.entries.find((entry) => entry.user_id === userId);
  let movement: HomeLeagueRank['movement'] = null;
  if (self) {
    // Movement compares the live position with the latest committed (published) position only.
    const published = (await rank).leaguePositions.find((item) => item.leagueId === league.id);
    movement = rankMovement(self.position, published?.position);
  }
  return {
    status: 'ok',
    value: {
      league_id: league.id,
      name: league.name,
      activeCount: active.length,
      activeCountExact: !list.truncated,
      top: standings.entries.slice(0, HOME_LEAGUE_TOP).map(row),
      self: self ? row(self) : null,
      movement
    }
  };
}

/**
 * Bounded Home composition for one caller. Every section settles independently against one
 * server `asOf`; only an authentication failure rejects the whole view. The selected community is
 * navigation context resolved against the caller's own active memberships, never permission:
 * every community-scoped read still runs through RLS-protected readers.
 */
export async function readHome(
  client: PlayerClient,
  userId: string,
  input: { community_id: string | null }
): Promise<HomeData> {
  const asOf = new Date().toISOString();
  const memberships = guard<HomeCommunity[]>(async () => {
    const communities = await readMemberships(client, userId, asOf);
    return communities.length === 0 ? { status: 'empty' } : { status: 'ok', value: communities };
  });
  const unread = readUnread(client);
  const ratingActivity = guard(async () => ({
    status: 'ok' as const,
    value: await readRatingActivity(client)
  }));

  // Observed so a rejection is never unhandled while the memberships read is still in flight.
  for (const pending of [unread, ratingActivity]) pending.catch(() => undefined);

  const communities = await memberships;
  const selection = resolveSelection(
    communities.status === 'ok' ? communities.value : [],
    input.community_id
  );
  const communityId = selection.selectedId;
  const unscoped = communities.status === 'error' ? ({ status: 'error' } as const) : null;
  const unavailable = unscoped ?? ({ status: 'unavailable' } as const);

  if (communityId === null) {
    const [unreadCount, rating] = await Promise.all([unread, ratingActivity]);
    return {
      asOf,
      communities,
      selection,
      matches: unavailable,
      actions: unavailable,
      ranking: unavailable,
      timezone: null,
      places: unavailable,
      open_matches: null,
      member_count: null,
      activity: rating.status === 'ok' ? mergedActivity(rating.value, []) : { status: 'error' },
      unread: unreadCount
    };
  }

  const upcoming = readUpcoming(client, communityId, asOf);
  const past = readEvents(client, 'past', communityId, LIST_LIMIT, asOf);
  const rank = readRankPage(client, userId, communityId);
  const available = readEvents(client, 'available', communityId, LIST_LIMIT, asOf);
  const timezone = readTimezone(client, communityId);
  // Observed here so a rejection is never unhandled before a section awaits it.
  for (const pending of [upcoming, past, rank, available, timezone]) pending.catch(() => undefined);

  const matches = guard<HomeMatches>(async () => {
    // The open list is secondary: its failure never hides the caller's own next match.
    const openList = available.catch((error: unknown) => {
      // guard-allow: raw-throw the section guard maps it with toClientError
      if (isSessionLoss(error)) throw error;
      return null;
    });
    const [mine, open] = await Promise.all([upcoming, openList]);
    const next = pickNearestUpcoming(mine.rows, asOf);
    // Start order means a found match is the nearest; none found over a bounded read is unknown.
    // Without a next match there is also nothing to show when the open list is unknown.
    if (next === null && (!mine.exhaustive || !open)) throw new Error('HOME_MATCHES_UNAVAILABLE');
    const cards = open && open.slice(0, HOME_AVAILABLE_LIMIT).map(toMatchCard);
    if (next === null && cards?.length === 0) return { status: 'empty' };
    const card = next ? toNextMatch(next, await readLineUp(client, next.event_id)) : null;
    return { status: 'ok', value: { next: card, available: cards } };
  });

  let openMatches: HomeOpenMatches | null = null;
  const places = guard<HomePlace[]>(async () => {
    const mine = await upcoming;
    if (pickNearestUpcoming(mine.rows, asOf)) return { status: 'unavailable' };
    if (!mine.exhaustive) throw new Error('HOME_MATCHES_UNAVAILABLE');
    const found = await readPlaces(client, communityId, asOf, available);
    if (found.places.length === 0) return { status: 'empty' };
    openMatches = found.open;
    return { status: 'ok', value: found.places };
  });
  const memberCount = places.then(({ status }) =>
    status === 'empty' ? readMemberCount(client, communityId) : null
  );

  const actions = guard<HomeActions>(async () => {
    const [mine, history] = await Promise.all([upcoming, past]);
    const organizing = mine.rows.filter(
      (row) => row.caller_badge === 'creator' && row.status === 'open' && !row.is_past
    );
    const counts = new Map<string, number>();
    // An unread tail of upcoming events may hold more organizer requests.
    let partial = !mine.exhaustive;
    for (let at = 0; at < organizing.length; at += REQUEST_BATCH) {
      await Promise.all(
        organizing.slice(at, at + REQUEST_BATCH).map(async (row) => {
          const { data, error } = await client.rpc('list_match_event_registration_requests', {
            p_match_event_id: row.event_id
          });
          assertSession(error);
          if (error || !Array.isArray(data)) {
            partial = true;
            return;
          }
          counts.set(row.event_id, data.length);
        })
      );
    }
    // The summary only counts pending groups; whether this caller may decide one is the
    // authoritative proposal reader's can_approve / can_reject, so non-reviewers see no action.
    const reviewable = new Map<string, ResultProposal[]>();
    const reviewing = history.filter(isResultReviewCandidate);
    for (let at = 0; at < reviewing.length; at += REQUEST_BATCH) {
      await Promise.all(
        reviewing.slice(at, at + REQUEST_BATCH).map(async (row) => {
          const { data, error } = await client.rpc('get_match_event_result_proposals', {
            p_match_event_id: row.event_id
          });
          assertSession(error);
          const proposals = error ? null : parseResultProposals(data);
          if (!proposals) {
            partial = true;
            return;
          }
          reviewable.set(
            row.event_id,
            proposals.filter(
              (proposal) =>
                proposal.status === 'pending' && (proposal.can_approve || proposal.can_reject)
            )
          );
        })
      );
    }
    const items = deriveActions(mine.rows, history, counts, reviewable);
    return items.length === 0 && !partial
      ? { status: 'empty' }
      : { status: 'ok', value: { items, partial } };
  });

  const skill = guard<HomeSkillRank>(async () => {
    const skillRank = skillRankOf((await rank).transitions);
    return skillRank ? { status: 'ok', value: skillRank } : { status: 'empty' };
  });
  const league = guard(() => readLeagueRank(client, userId, communityId, rank));
  const ranking = Promise.all([skill, league]).then(
    ([skillSection, leagueSection]): HomeSection<HomeRanking> => ({
      status: 'ok',
      value: { skill: skillSection, league: leagueSection }
    })
  );

  const activity = guard<HomeActivity[]>(async () => {
    const rating = await ratingActivity;
    if (rating.status !== 'ok') return { status: 'error' };
    const page = await rank;
    return mergedActivity(rating.value, page.transitions, page.truncated);
  });

  const [
    matchesSection,
    actionsSection,
    rankingSection,
    activitySection,
    placesSection,
    unreadCount,
    zone,
    members
  ] = await Promise.all([
    matches,
    actions,
    ranking,
    activity,
    places,
    unread,
    timezone,
    memberCount
  ]);
  return {
    asOf,
    communities,
    selection,
    matches: matchesSection,
    actions: actionsSection,
    ranking: rankingSection,
    activity: activitySection,
    timezone: zone,
    places: placesSection,
    open_matches: openMatches,
    member_count: members,
    unread: unreadCount
  };
}

function mergedActivity(
  ratingItems: Parameters<typeof mergeActivity>[0],
  transitions: Parameters<typeof mergeActivity>[1],
  truncated = false
): HomeSection<HomeActivity[]> {
  const items = mergeActivity(ratingItems, transitions, truncated);
  return items.length === 0 ? { status: 'empty' } : { status: 'ok', value: items };
}
