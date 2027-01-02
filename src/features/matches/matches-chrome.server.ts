import { toClientError } from '../../lib/client-error.server';
import { noteFailure } from '../../lib/diagnostics.server';
import { assertSession, isSessionLoss } from '../../lib/session-loss.server';
import { readMemberships, readMyCommunities, readUnread } from '../community/memberships.server';
import type { MyCommunity } from '../community/my-communities';
import type { HomeCommunity } from '../home/home-contracts';
import type { PlayerClient } from '../player/player.server';

export type MatchesChrome = {
  /** Null when they could not be read. */
  communities: HomeCommunity[] | null;
  /** For the switcher: also requests and invitations. Null when it could not be read. */
  my_communities: MyCommunity[] | null;
  /** Null means all communities. */
  community_id: string | null;
  /** The requested community is not one of the caller's. */
  unavailable: boolean;
  unread: number | null;
  /** Null when the player has no level; absent when it could not be read. */
  level?: number | null;
};

async function orElse<T>(read: Promise<T>, fallback: T): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (isSessionLoss(error)) throw toClientError(error);
    noteFailure(error);
    return fallback;
  }
}

async function readLevel(client: PlayerClient, userId: string): Promise<number | null | undefined> {
  const { data, error } = await client
    .from('global_player_ratings')
    .select('display_level')
    .eq('user_id', userId)
    .maybeSingle();
  assertSession(error);
  if (error) return undefined;
  return data?.display_level ?? null;
}

/** Everything around a match list. The community is navigation context, never permission. */
export async function readMatchesChrome(
  client: PlayerClient,
  userId: string,
  input: { community_id: string | null }
): Promise<MatchesChrome> {
  const [communities, myCommunities, unread, level] = await Promise.all([
    orElse<HomeCommunity[] | null>(readMemberships(client, userId, new Date().toISOString()), null),
    orElse<MyCommunity[] | null>(readMyCommunities(client), null),
    orElse(readUnread(client), null),
    orElse(readLevel(client, userId), undefined)
  ]);
  // Without the memberships the request cannot be judged, so it is never widened silently.
  const unavailable =
    input.community_id !== null &&
    communities !== null &&
    !communities.some(({ id }) => id === input.community_id);
  return {
    communities,
    my_communities: myCommunities,
    community_id: unavailable ? null : input.community_id,
    unavailable,
    unread,
    ...(level !== undefined && { level })
  };
}
