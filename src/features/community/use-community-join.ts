import { useState } from 'react';
import { useUpdateGuard } from '../pwa/update-guard';
import { getMyCommunityEntry } from './community-entry.functions';
import { joinCommunity } from './community.functions';
import { isSessionExpired, type ListedCommunity } from './use-community-discovery';

export type JoinState =
  | 'joining'
  | 'joined'
  | 'requested'
  /** It takes no new members this way any more. */
  | 'notEligible'
  /** Only an admin can let the player back in. */
  | 'inactive'
  | 'failed'
  | 'offline';

export type Joined = {
  /** As the card showed it, with the player counted in. */
  community: ListedCommunity;
  /** Its place and list, so a card stays where it was when the list is read again. */
  index: number;
  list: string;
};

const refusals: Record<string, JoinState> = {
  COMMUNITY_NOT_ELIGIBLE: 'notEligible',
  MEMBERSHIP_INACTIVE: 'inactive'
};

/** What the server says the player already is there; null when it cannot say. */
async function readStanding(communityId: string): Promise<'joined' | 'requested' | null> {
  const entry = await getMyCommunityEntry({ data: { community_id: communityId } });
  if (entry.state === 'active') return 'joined';
  return entry.state === 'waiting' ? 'requested' : null;
}

/** Joins or asks to join, and keeps what happened by community. Each one is busy on its own. */
export function useCommunityJoin({ onExpired }: { onExpired: () => void }) {
  const [states, setStates] = useState<Record<string, JoinState>>({});
  const [joined, setJoined] = useState<Record<string, Joined>>({});
  const [lastJoined, setLastJoined] = useState<{ id: string; name: string } | null>(null);
  const [changed, setChanged] = useState<{ name: string; state: JoinState } | null>(null);
  useUpdateGuard(Object.values(states).some((state) => state === 'joining' || state === 'failed'));

  const set = (id: string, state: JoinState) =>
    setStates((previous) => ({ ...previous, [id]: state }));

  async function join(community: ListedCommunity, index: number, list = '') {
    const before = states[community.id];
    if (before && before !== 'failed' && before !== 'offline') return;
    if (!navigator.onLine) {
      set(community.id, 'offline');
      return;
    }
    set(community.id, 'joining');
    // `added` is the player, when this tap made them a member.
    const done = (state: 'joined' | 'requested', added: number) => {
      set(community.id, state);
      setChanged({ name: community.name, state });
      if (state !== 'joined') return;
      const member_count = community.member_count + added;
      setJoined((previous) => ({
        ...previous,
        [community.id]: { community: { ...community, member_count }, index, list }
      }));
      setLastJoined({ id: community.id, name: community.name });
    };
    try {
      const result = await joinCommunity({ data: { community_id: community.id } });
      done(result.status === 'active' ? 'joined' : 'requested', result.status === 'active' ? 1 : 0);
    } catch (error) {
      if (isSessionExpired(error)) return onExpired();
      const message = error instanceof Error ? error.message : '';
      if (message === 'ALREADY_MEMBER_OR_PENDING') {
        try {
          const standing = await readStanding(community.id);
          if (standing) return done(standing, 0);
        } catch (readError) {
          if (isSessionExpired(readError)) return onExpired();
        }
      }
      set(
        community.id,
        Object.hasOwn(refusals, message) ? (refusals[message] ?? 'failed') : 'failed'
      );
    }
  }

  return { states, joined, lastJoined, changed, join };
}
