import { noteFailure } from '../../lib/diagnostics.server';
import { assertSession } from '../../lib/session-loss.server';
import type { HomeCommunity } from '../home/home-contracts';
import { sortCommunities } from '../home/home-model';
import type { PlayerClient } from '../player/player.server';
import { decodeMyCommunities, type MyCommunity } from './my-communities';

const MEMBERSHIP_PAGE = 50;
const MEMBERSHIP_MAX_PAGES = 10;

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
    if (error) throw new Error('MEMBERSHIPS_UNAVAILABLE');
    const rows = data ?? [];
    ids.push(...rows.map(({ community_id }) => community_id));
    if (rows.length < MEMBERSHIP_PAGE) return ids;
  }
  throw new Error('MEMBERSHIPS_UNAVAILABLE');
}

/** The caller's communities in switcher order. */
export async function readMemberships(
  client: PlayerClient,
  userId: string,
  asOf: string
): Promise<HomeCommunity[]> {
  const ids = await readMembershipIds(client, userId, asOf);
  const chunks: string[][] = [];
  for (let at = 0; at < ids.length; at += MEMBERSHIP_PAGE)
    chunks.push(ids.slice(at, at + MEMBERSHIP_PAGE));
  const found = await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await client.from('communities').select('id,name').in('id', chunk);
      assertSession(error);
      if (error) throw new Error('MEMBERSHIPS_UNAVAILABLE');
      return data ?? [];
    })
  );
  return sortCommunities(found.flat());
}

/** Memberships, pending requests and open invitations of the caller, in switcher order. */
export async function readMyCommunities(client: PlayerClient): Promise<MyCommunity[]> {
  const { data, error } = await client.rpc('list_my_communities');
  assertSession(error);
  if (error) throw new Error('MEMBERSHIPS_UNAVAILABLE');
  return decodeMyCommunities(data);
}

/** Null when unknown. */
export async function readUnread(client: PlayerClient): Promise<number | null> {
  const { data, error } = await client.rpc('count_my_unread_notifications');
  assertSession(error);
  if (!error && typeof data !== 'number') noteFailure(new Error('UNREADABLE_RESPONSE'));
  return error || typeof data !== 'number' ? null : data;
}
