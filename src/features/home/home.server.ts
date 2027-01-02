import { toClientError } from '../../lib/client-error.server';
import { noteFailure } from '../../lib/diagnostics.server';
import { assertSession, isSessionLoss } from '../../lib/session-loss.server';
import { readMemberships, readMyCommunities, readUnread } from '../community/memberships.server';
import { decodeLeagueList } from '../leagues/league-decoders';
import { decodeLeagueStandings } from '../leagues/league-standings-decoders';
import { decodeMatchCreationOptions, decodeMatchRpcListRows } from '../matches/match-decoders';
import { parseMatchRoster, parseMyMatchRegistration } from '../matches/match-registration-model';
import { readResultReviewQueue } from '../matches/result-review-queue.server';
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
  HomeLeagueStanding,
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
  lineUpOf,
  mergeActivity,
  openPlacesOf,
  pickNearestUpcoming,
  rankMovement,
  resolveSelection,
  skillRankOf,
  toMatchCard,
  toNextMatch
} from './home-model';

const LIST_LIMIT = 20;
const EVENT_PAGE = 50;
const EVENT_MAX_PAGES = 4;
const REQUEST_BATCH = 10;
const PLACES_MAX_PAGES = 3;
const RANK_HISTORY_LIMIT = 20;

/** Section boundary: ordinary failures become `error`; authentication failures propagate. */
async function guard<T>(read: () => Promise<HomeSection<T>>): Promise<HomeSection<T>> {
  try {
    return await read();
  } catch (error) {
    if (isSessionLoss(error)) throw toClientError(error);
    noteFailure(error);
    return { status: 'error' };
  }
}

async function readEvents(
  client: PlayerClient,
  entry: 'available' | 'my',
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
  const entries = roster.error ? null : parseMatchRoster(roster.data);
  const registration = own.error ? null : parseMyMatchRegistration(own.data);
  const lineUp = lineUpOf(entries, registration);
  if (lineUp.status === 'unavailable')
    // A failed read already recorded its code; otherwise the payloads are bad or disagree.
    noteFailure(
      roster.error || own.error
        ? new Error('HOME_LINE_UP_UNAVAILABLE')
        : new Error('UNREADABLE_RESPONSE')
    );
  return lineUp;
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
  const hasPlace = ({ seats }: HomePlace) => seats !== null;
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
      noteFailure(error);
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
  } catch (failure) {
    noteFailure(failure);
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
    noteFailure(error);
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
  const standing = (
    entry: (typeof standings.entries)[number] | undefined
  ): HomeLeagueStanding | null =>
    entry
      ? {
          ...row(entry),
          matches: entry.matches,
          draws: entry.draws,
          sets_won: entry.sets_won,
          sets_lost: entry.sets_lost,
          set_differential: entry.set_differential
        }
      : null;
  const self = standings.entries.find((entry) => entry.user_id === userId);
  // Entries come in table order, so the neighbours are the closest ones on each side.
  const ahead = self && standings.entries.findLast((entry) => entry.position < self.position);
  const behind = self && standings.entries.find((entry) => entry.position > self.position);
  const tied =
    self && standings.entries.find((entry) => entry !== self && entry.position === self.position);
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
      movement,
      detail: {
        timezone: league.timezone,
        start_date: league.start_date,
        end_date: league.end_date,
        end_mode: league.end_mode,
        participants: standings.entries.length,
        self: standing(self),
        ahead: standing(ahead),
        behind: standing(behind),
        tied: standing(tied)
      }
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
  // Without it the switcher shows the names only.
  const switcherRows = readMyCommunities(client).catch((error: unknown) => {
    // guard-allow: raw-throw same as the unread read: a lost session rejects the whole view
    if (isSessionLoss(error)) throw error;
    noteFailure(error);
    return null;
  });
  const ratingActivity = guard(async () => ({
    status: 'ok' as const,
    value: await readRatingActivity(client)
  }));

  // Observed so a rejection is never unhandled while the memberships read is still in flight.
  for (const pending of [unread, switcherRows, ratingActivity]) pending.catch(() => undefined);

  const communities = await memberships;
  const selection = resolveSelection(
    communities.status === 'ok' ? communities.value : [],
    input.community_id
  );
  const communityId = selection.selectedId;
  const unscoped = communities.status === 'error' ? ({ status: 'error' } as const) : null;
  const unavailable = unscoped ?? ({ status: 'unavailable' } as const);

  if (communityId === null) {
    const [unreadCount, myCommunities, rating] = await Promise.all([
      unread,
      switcherRows,
      ratingActivity
    ]);
    return {
      asOf,
      communities,
      my_communities: myCommunities,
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
  const reviewQueue = readResultReviewQueue(client, { userId, communityId, asOf });
  const rank = readRankPage(client, userId, communityId);
  const available = readEvents(client, 'available', communityId, LIST_LIMIT, asOf);
  const timezone = readTimezone(client, communityId);
  // Observed here so a rejection is never unhandled before a section awaits it.
  for (const pending of [upcoming, reviewQueue, rank, available, timezone])
    pending.catch(() => undefined);

  const matches = guard<HomeMatches>(async () => {
    // The open list is secondary: its failure never hides the caller's own next match.
    const openList = available.catch((error: unknown) => {
      // guard-allow: raw-throw the section guard maps it with toClientError
      if (isSessionLoss(error)) throw error;
      noteFailure(error);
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
    const [mine, queue] = await Promise.all([upcoming, reviewQueue]);
    const organizing = mine.rows.filter(
      (row) => row.caller_badge === 'creator' && row.status === 'open' && !row.is_past
    );
    const counts = new Map<string, number>();
    // An unread tail of upcoming events may hold more organizer requests.
    let partial = !mine.exhaustive || queue.partial;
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
    const items = deriveActions(
      mine.rows,
      queue.reviews.map(({ row }) => row),
      counts,
      new Map(queue.reviews.map(({ row, proposals }) => [row.event_id, proposals]))
    );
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
    members,
    myCommunities
  ] = await Promise.all([
    matches,
    actions,
    ranking,
    activity,
    places,
    unread,
    timezone,
    memberCount,
    switcherRows
  ]);
  return {
    asOf,
    communities,
    my_communities: myCommunities,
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
