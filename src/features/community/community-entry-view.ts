import { openPlacesOf } from '../home/home-model';
import type { HomePlace } from '../home/home-contracts';
import { listMatchEvents } from '../matches/matches.functions';
import { getMyInboxTimezone } from '../notifications/notification-inbox.functions';
import { getMyPlayerProfile } from '../player/player.functions';
import { getMyCommunityEntry } from './community-entry.functions';
import type { CommunityEntryState } from './community-entry';
import { listMyCommunities, listPublicCommunities } from './community.functions';
import { isSessionExpired, type ListedCommunity } from './use-community-discovery';

/** One community's entry screen: the status and what the screen of that status adds. */
export type CommunityEntryView = {
  /** Null when the link names no community. */
  communityId: string | null;
  entry: CommunityEntryState;
  /** The read's own "now", so that server and browser word times alike. */
  asOf: string;
  timeZone: string | null;
  viewerName: string | null;
  /** Open matches at the player's level, for a member. */
  places: HomePlace[];
  /** The first of the player's other communities. */
  other: { id: string; name: string } | null;
  /** Public communities to join instead. */
  suggestions: ListedCommunity[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const entryView = (
  communityId: string | null,
  entry: CommunityEntryState
): CommunityEntryView => ({
  communityId,
  entry,
  asOf: new Date().toISOString(),
  timeZone: null,
  viewerName: null,
  places: [],
  other: null,
  suggestions: []
});

/** An extra of the screen: without it the part is left out. A lost session is not an extra. */
async function extra<T>(read: Promise<T>, fallback: T): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (isSessionExpired(error)) throw error;
    return fallback;
  }
}

async function readOther(communityId: string | null) {
  const mine = await extra(listMyCommunities(), []);
  const found = mine.find(({ id, relation }) => relation === 'member' && id !== communityId);
  return found ? { id: found.id, name: found.name } : null;
}

const readSuggestions = () =>
  extra(
    listPublicCommunities({ data: { join_policy: 'instant', limit: 20, offset: 0 } }).then(
      (page) => page.communities
    ),
    []
  );

async function readMember(communityId: string) {
  const profile = await extra(getMyPlayerProfile(), null);
  if (!profile || profile.display_level === null)
    return { viewerName: profile?.display_name ?? null, places: [] };
  // Not every available match has a place for the viewer: read a full page, then keep two.
  const places = await extra(
    listMatchEvents({
      data: { entry: 'available', community_id: communityId, my_level: true, limit: 20 }
    }).then((list) => openPlacesOf(list.items).slice(0, 2)),
    []
  );
  return { viewerName: profile.display_name, places };
}

/** Fails only when the status itself cannot be read. */
export async function loadCommunityEntry(id: string | null): Promise<CommunityEntryView> {
  const communityId = id !== null && UUID.test(id) ? id : null;
  const view = entryView(
    communityId,
    communityId === null
      ? { state: 'unavailable' }
      : await getMyCommunityEntry({ data: { community_id: communityId } })
  );
  switch (view.entry.state) {
    case 'invited':
      return view;
    case 'waiting':
      return { ...view, timeZone: await extra(getMyInboxTimezone(), null) };
    case 'active': {
      const [member, other, timeZone] = await Promise.all([
        readMember(communityId!),
        readOther(communityId),
        extra(getMyInboxTimezone(), null)
      ]);
      return { ...view, ...member, other, timeZone };
    }
    default: {
      const [other, suggestions] = await Promise.all([readOther(communityId), readSuggestions()]);
      return { ...view, other, suggestions };
    }
  }
}
