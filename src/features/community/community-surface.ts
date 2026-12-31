import { trackReads, type ReadTracker } from '../../lib/read-failures';
import { getHome } from '../home/home.functions';
import { parseHomeSearch } from '../home/home.validators';
import type { HomeData } from '../home/home-contracts';
import { listMyLeagueCommunities } from '../leagues/league.functions';
import { getMyPlayerProfile } from '../player/player.functions';
import { loadRatingView } from '../player/rating-view';
import {
  getCommunityAdminContext,
  listMyAdminCommunities,
  searchCommunityMembers
} from './community-admin.functions';
import { listMyCommunityNotifications } from './community-request.functions';
import { getPublicCommunity } from './community.functions';

export type CommunityView = 'overview' | 'ranking';
export type RankingKind = 'skill' | 'league';

/** Same page size the admin lists read, so one page proves a count only when it is not full. */
export const JOIN_REQUEST_PAGE_SIZE = 50;

/**
 * Pending join requests as far as one authorized page proves: exact when the page is not full,
 * otherwise a lower bound (the search has no total). Non-admins and failed reads are unavailable.
 */
export type JoinRequestCount =
  | { status: 'ok'; total: number; exact: boolean }
  | { status: 'unavailable' };

export function joinRequestCount(rows: readonly unknown[]): JoinRequestCount {
  return { status: 'ok', total: rows.length, exact: rows.length < JOIN_REQUEST_PAGE_SIZE };
}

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
    // Without it the admin's own reads are skipped too.
    optional(
      reads,
      listMyAdminCommunities(),
      [],
      'adminCommunities',
      'adminContext',
      'joinRequests'
    )
  ]);
  const selection = resolveCommunitySurface(home, validId ?? communityId);
  reads.mark(selection.status === 'error', '*');
  if (selection.status === 'error' || selection.status === 'denied') return reads.done(selection);
  reads.mark(home.matches.status === 'error', 'matches');
  reads.mark(home.activity.status === 'error', 'activity');
  reads.mark(home.ranking.status === 'error', 'ranking');
  if (view === 'ranking') {
    if (selection.status !== 'ready') return reads.done(selection);
    const [profile, rating] = await Promise.all([getMyPlayerProfile(), loadRatingView()]);
    reads.answered(rating, 'level');
    return reads.done({
      ...selection,
      view,
      adminCommunities,
      level: (rating.status === 'ok' ? rating.summary.summary : null) ?? profile,
      profile,
      ranking: home.ranking
    } as const);
  }
  const adminId =
    selection.status === 'ready' && adminCommunities.some(({ id }) => id === selection.selected.id)
      ? selection.selected.id
      : null;
  const unavailable: JoinRequestCount = { status: 'unavailable' };
  const [metadata, adminContext, joinRequests, leagueCommunities, inbox] = await Promise.all([
    selection.status === 'ready'
      ? optional(
          reads,
          getPublicCommunity({ data: { community_id: selection.selected.id } }),
          undefined,
          'metadata'
        )
      : null,
    adminId
      ? optional(
          reads,
          getCommunityAdminContext({ data: { community_id: adminId } }),
          null,
          'adminContext'
        )
      : null,
    // Read only for the selected community's admins; everyone else never triggers the request.
    adminId
      ? optional(
          reads,
          searchCommunityMembers({
            data: {
              community_id: adminId,
              query: '',
              status: 'pending',
              offset: 0,
              limit: JOIN_REQUEST_PAGE_SIZE
            }
          }).then(joinRequestCount),
          unavailable,
          'joinRequests'
        )
      : unavailable,
    optional(reads, listMyLeagueCommunities(), [], 'leagueCommunities'),
    optional(
      reads,
      listMyCommunityNotifications({ data: { offset: 0, limit: 20 } }).then((items) => ({
        items,
        error: false
      })),
      { items: null, error: true },
      'inbox'
    )
  ]);
  return reads.done({
    ...selection,
    view,
    adminCommunities,
    metadata,
    adminContext,
    joinRequests,
    leagueCommunities,
    inbox,
    matches: home.matches,
    activity: home.activity
  } as const);
}

export type CommunitySurfaceData = Awaited<ReturnType<typeof loadCommunitySurface>>;
