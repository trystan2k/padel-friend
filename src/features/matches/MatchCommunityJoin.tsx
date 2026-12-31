import { useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommunityCard } from '../../components/ui/CommunityCard/CommunityCard';
import { useUpdateGuard } from '../pwa/update-guard';
import { joinCommunity } from '../community/community.functions';
import type { PublicCommunity } from '../community/community.validators';
import { refreshRoute } from '../../lib/refresh-route';

/** What the loader read about the community of a members-only match. */
export type MatchCommunity =
  | {
      status: 'ok';
      /** Null for a private community, which nobody can join from here. */
      community: PublicCommunity | null;
      /** The caller's membership, when they have one that isn't active. */
      membership: 'pending' | 'inactive' | null;
    }
  | { status: 'error' };

export type CommunityJoinState =
  | { kind: 'join'; name: string; approval: boolean }
  | { kind: 'checking' | 'inactive' | 'not_open'; name: string }
  | { kind: 'members_only' }
  | { kind: 'read_failed' };

type Outcome = 'checking' | 'inactive' | 'not_open';
export type CommunityJoinFeedback = 'joined' | 'failed' | 'offline';

/**
 * Joining the community of a members-only match, a step of its own before joining the match. One
 * press sends one request, and nothing is queued offline.
 */
export function useCommunityJoin(read: MatchCommunity | null, fallbackName: string) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [feedback, setFeedback] = useState<CommunityJoinFeedback | null>(null);
  // Kept after the join: the reloaded page no longer reads the community.
  const [joinedName, setJoinedName] = useState<string | null>(null);
  const running = useRef(false);
  useUpdateGuard(pending);

  const community = read?.status === 'ok' ? read.community : null;
  const name = community?.name ?? fallbackName;
  const state = ((): CommunityJoinState => {
    if (read?.status === 'error') return { kind: 'read_failed' };
    if (outcome) return { kind: outcome, name };
    if (read?.membership === 'pending') return { kind: 'checking', name };
    if (read?.membership === 'inactive') return { kind: 'inactive', name };
    if (!community) return { kind: 'members_only' };
    return { kind: 'join', name, approval: community.join_policy === 'admin_approval' };
  })();

  async function join() {
    if (running.current || !community) return;
    if (!navigator.onLine) {
      setFeedback('offline');
      return;
    }
    running.current = true;
    setPending(true);
    setFeedback(null);
    try {
      const result = await joinCommunity({ data: { community_id: community.id } });
      if (result.status === 'active') {
        setJoinedName(community.name);
        setFeedback('joined');
        await refreshRoute(router).catch(() => undefined);
      } else setOutcome('checking');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'MEMBERSHIP_INACTIVE') setOutcome('inactive');
      else if (code === 'COMMUNITY_NOT_ELIGIBLE') setOutcome('not_open');
      // The page is stale: show what the server has now.
      else if (code === 'ALREADY_MEMBER_OR_PENDING')
        await refreshRoute(router).catch(() => undefined);
      else {
        setFeedback('failed');
        // No answer: the request may have been stored.
        await refreshRoute(router).catch(() => undefined);
      }
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return { state, pending, feedback, joinedName, join: () => void join() };
}

export type CommunityJoin = ReturnType<typeof useCommunityJoin>;

/** The community that hosts a members-only match (frame JLqMT). Its action is in the sticky bar. */
export function MatchCommunityCard({ name }: { name: string }) {
  const { t } = useTranslation();
  return (
    <CommunityCard
      name={name}
      meta={t('matches.detail.community.hosts')}
      glyph={name.trim().charAt(0).toLocaleUpperCase()}
    />
  );
}
