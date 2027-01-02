import { trackReads, type ReadTracker } from '../../lib/read-failures';
import { getHome } from '../home/home.functions';
import { parseHomeSearch } from '../home/home.validators';
import type { HomeData, HomeLeagueRank, HomeSection } from '../home/home-contracts';
import { getLeagueViewerContext } from '../leagues/league.functions';
import { listMatchEvents } from '../matches/matches.functions';
import type { CommunityMonth } from '../statistics/statistics-community-contracts';
import { getCommunityStatistics } from '../statistics/statistics-community.functions';
import { communityScopeFilters } from '../statistics/statistics-search';
import { getCommunitySkillRanking } from './community-ranking.functions';
import { listMyAdminCommunities } from './community-admin.functions';
import { listMyCommunityNotifications } from './community-request.functions';
import { getCommunityOverview, listPublicCommunities } from './community.functions';

export type CommunityView = 'overview' | 'ranking';
export type RankingKind = 'skill' | 'league';

export function parseRankingSearch(search: Record<string, unknown>): { by?: 'league' } {
  return search.by === 'league' ? { by: 'league' } : {};
}

function optional<T, F>(
  reads: ReadTracker,
  promise: Promise<T>,
  fallback: F,
  ...keys: string[]
): Promise<T | F> {
  return promise.catch((error: unknown) => {
    if (error instanceof Error && error.message === 'UNAUTHENTICATED') throw error;
    reads.caught(error, ...keys);
    return fallback;
  });
}

export type LeaguePlace =
  /** No active League. */
  | { status: 'none' }
  | { status: 'failed' }
  | {
      status: 'ok';
      id: string;
      name: string;
      players: number;
      /** Nobody has a result yet. */
      unplayed: boolean;
      /** Null when the player is not in the table. */
      self: { position: number; wins: number; losses: number; draws: number } | null;
    };

/** The viewer's line of the League the Ranking tab shows. */
function leaguePlace(section: HomeSection<HomeLeagueRank>): LeaguePlace {
  if (section.status === 'empty') return { status: 'none' };
  if (section.status !== 'ok') return { status: 'failed' };
  const { league_id: id, name, detail } = section.value;
  const self = detail?.self ?? null;
  return {
    status: 'ok',
    id,
    name,
    players: detail?.participants ?? 0,
    unplayed: self?.matches === 0 && !detail?.ahead && !detail?.behind && !detail?.tied?.matches,
    self: self && {
      position: self.position,
      wins: self.wins,
      losses: self.losses,
      draws: self.draws
    }
  };
}

/** The latest of the months with the most matches, as `YYYY-MM`; null without a match. */
function busiestMonth(months: CommunityMonth[]) {
  let busiest: CommunityMonth | null = null;
  for (const month of months)
    if (month.groups > 0 && month.groups >= (busiest?.groups ?? 0)) busiest = month;
  return busiest?.month ?? null;
}

/** Never show a fallback community's data under an explicit, unauthorized URL. */
export function resolveCommunitySurface(home: HomeData, requestedId: string | null) {
  if (home.communities.status === 'error') return { status: 'error' } as const;
  const communities = home.communities.status === 'ok' ? home.communities.value : [];
  const selected = communities.find(({ id }) => id === home.selection.selectedId);
  if (requestedId !== null && selected?.id !== requestedId)
    return { status: 'denied', communities } as const;
  return selected
    ? ({ status: 'ready', selected, communities } as const)
    : ({ status: 'empty' } as const);
}

export async function loadCommunitySurface(communityId: string | null, view: CommunityView) {
  const validId = parseHomeSearch({ community: communityId }).community ?? null;
  const reads = trackReads();
  const [home, adminCommunities] = await Promise.all([
    getHome({ data: { community_id: validId } }),
    view === 'ranking' ? optional(reads, listMyAdminCommunities(), [], 'adminCommunities') : []
  ]);
  const selection = resolveCommunitySurface(home, validId ?? communityId);
  reads.mark(selection.status === 'error', '*');
  const unread = home.unread;
  reads.mark(unread === null, 'unread');
  if (selection.status === 'error' || selection.status === 'denied')
    return reads.done({ ...selection, unread });
  if (view === 'overview') reads.mark(home.activity.status === 'error', 'activity');
  reads.mark(home.my_communities === null, 'my_communities');
  const { my_communities } = home;
  if (view === 'ranking') {
    // With its view, so the type of the overview without a community stays apart from it.
    if (selection.status !== 'ready')
      return reads.done({ ...selection, view, unread, my_communities });
    const league = home.ranking.status === 'ok' ? home.ranking.value.league : null;
    reads.mark(home.ranking.status === 'error' || league?.status === 'error', 'ranking');
    // The next match belongs to the League shown: a lost League read keeps both.
    reads.tie(['ranking'], ['viewer']);
    // Each part fails alone.
    const [members, viewer] = await Promise.all([
      optional(
        reads,
        getCommunitySkillRanking({ data: { community_id: selection.selected.id } }),
        null,
        'members'
      ),
      league?.status === 'ok'
        ? optional(
            reads,
            getLeagueViewerContext({ data: { league_id: league.value.league_id } }),
            null,
            'viewer'
          )
        : null
    ]);
    return reads.done({
      ...selection,
      view,
      adminCommunities,
      unread,
      my_communities,
      asOf: home.asOf,
      ranking: home.ranking,
      members,
      viewer
    } as const);
  }
  const inbox = optional(
    reads,
    listMyCommunityNotifications({ data: { offset: 0, limit: 20 } }).then((items) => ({
      items,
      error: false
    })),
    { items: null, error: true },
    'inbox'
  );
  if (selection.status !== 'ready') {
    const [suggestions, items] = await Promise.all([
      optional(
        reads,
        listPublicCommunities({ data: { join_policy: 'instant', limit: 20, offset: 0 } }).then(
          (page) => page.communities
        ),
        null,
        'suggestions'
      ),
      inbox
    ]);
    return reads.done({ ...selection, view, unread, my_communities, suggestions, inbox: items });
  }
  const community_id = selection.selected.id;
  const section = home.ranking.status === 'ok' ? home.ranking.value.league : home.ranking;
  reads.mark(section.status === 'error', 'league');
  const statisticsFilters = communityScopeFilters(community_id, {});
  const [facts, upcoming, members, statistics, items] = await Promise.all([
    // Its role and request count come with it: a lost read keeps all three.
    optional(
      reads,
      getCommunityOverview({ data: { community_id } }),
      null,
      'facts',
      'role',
      'pending'
    ),
    // The same rows as "All matches" lists, so the two agree.
    optional(
      reads,
      listMatchEvents({ data: { entry: 'available', community_id, limit: 2 } }),
      null,
      'upcoming'
    ),
    // The source of the Ranking tab, so the places cannot disagree.
    optional(
      reads,
      getCommunitySkillRanking({ data: { community_id, limit: 1 } }),
      null,
      'members'
    ),
    reads.read(
      getCommunityStatistics({ data: statisticsFilters }),
      { status: 'error' as const, code: 'STATISTICS_UNAVAILABLE' as const },
      'busiest'
    ),
    inbox
  ]);
  const own = my_communities?.find(({ id }) => id === community_id);
  const membership = own?.relation === 'member' ? own : null;
  return reads.done({
    ...selection,
    view,
    unread,
    my_communities,
    facts,
    // Either read can say who runs the community; neither gives a member anything to count.
    role: facts?.role ?? membership?.role ?? null,
    pending: facts?.pending_count ?? membership?.pending_count ?? null,
    upcoming: upcoming && { items: upcoming.items, asOf: upcoming.as_of ?? home.asOf },
    members: members && { total: members.total, self: members.self },
    league: leaguePlace(section),
    busiest: statistics.status === 'ok' ? busiestMonth(statistics.value.months) : null,
    inbox: items,
    activity: home.activity
  } as const);
}

export type CommunitySurfaceData = Awaited<ReturnType<typeof loadCommunitySurface>>;
