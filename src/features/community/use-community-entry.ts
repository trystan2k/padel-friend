import { useEffect, useRef, useState } from 'react';
import { SKIPPED } from '../../lib/authoritative-refresh';
import { useNewSeed } from '../../lib/page-reread';
import { useAuthoritativeRefresh } from '../../lib/use-authoritative-refresh';
import { useUpdateGuard } from '../pwa/update-guard';
import { acceptMyCommunityInvitation } from './community-entry.functions';
import { entryView, loadCommunityEntry, type CommunityEntryView } from './community-entry-view';
import { isSessionExpired } from './use-community-discovery';

/**
 * PJ001–PJ008: the database refused this invitation, so the screen is read again and shows what is
 * true now.
 */
const refusals = new Set([
  'INVITATION_INVALID',
  'INVITATION_EXPIRED',
  'INVITATION_USED',
  'INVITATION_REVOKED',
  'INVITATION_NOT_FOR_USER',
  'ALREADY_MEMBER_OR_PENDING',
  'COMMUNITY_NOT_ELIGIBLE',
  'MEMBERSHIP_INACTIVE'
]);

const login = () =>
  window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);

function useOnline(): boolean | null {
  // Null on the server and until mounted: nothing is said either way.
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    const update = () => setOnline(window.navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** The status of one community on screen: read again on return, and the one accept. */
export function useCommunityEntry(initial: CommunityEntryView) {
  const [{ view, changes, answeredAt }, setShown] = useState({
    view: initial,
    /** How often the status changed on this page. */
    changes: 0,
    /** When this page last read or answered the status itself. */
    answeredAt: ''
  });
  const [pending, setPending] = useState(false);
  /** `unconfirmed`: no answer. `refused`: the server said no and the invitation is still open. */
  const [failure, setFailure] = useState<'unconfirmed' | 'refused' | null>(null);
  const online = useOnline();
  const busy = useRef(false);
  /** Counts the answers sent, so that a read started before one cannot undo it. */
  const answers = useRef(0);
  const { communityId } = initial;
  useUpdateGuard(pending || failure === 'unconfirmed');

  function show(next: CommunityEntryView, answered = next.asOf) {
    setShown((shown) => ({
      view: next,
      changes: shown.changes + (next.entry.state === shown.view.entry.state ? 0 : 1),
      answeredAt: answered
    }));
  }

  // The router shows its cached read first and hands over the fresh one later. One that arrives
  // during an accept, or that is older than what this page read itself, would undo the answer.
  useNewSeed(initial, (seed) => {
    if (pending || seed.asOf < answeredAt) return;
    show(seed, answeredAt);
    setFailure(null);
  });

  const { refreshNow } = useAuthoritativeRefresh({
    scope: `community-entry:${communityId}`,
    enabled: communityId !== null,
    refresh: async () => {
      // An answer on its way reads the status itself.
      if (busy.current) return SKIPPED;
      const generation = answers.current;
      try {
        const next = await loadCommunityEntry(communityId);
        if (generation !== answers.current) return SKIPPED;
        show(next);
        setFailure(null);
      } catch (error) {
        if (isSessionExpired(error)) return login();
        throw error;
      }
      return undefined;
    }
  });

  async function accept() {
    const { entry } = view;
    if (busy.current || entry.state !== 'invited' || !navigator.onLine) return;
    busy.current = true;
    answers.current += 1;
    setPending(true);
    setFailure(null);
    try {
      const { status } = await acceptMyCommunityInvitation({
        data: { community_id: communityId! }
      });
      try {
        show(await loadCommunityEntry(communityId));
      } catch {
        // The answer of the accept is enough to show the right screen.
        show(
          entryView(
            communityId,
            status === 'active'
              ? {
                  state: 'active',
                  name: entry.name,
                  inviter_name: entry.inviter_name,
                  via_invitation: true
                }
              : {
                  state: 'waiting',
                  name: entry.name,
                  visibility: entry.visibility,
                  requested_at: new Date().toISOString(),
                  via_invitation: true
                }
          )
        );
      }
    } catch (error) {
      if (isSessionExpired(error)) return login();
      if (!(error instanceof Error && refusals.has(error.message))) {
        setFailure('unconfirmed');
        return;
      }
      try {
        const next = await loadCommunityEntry(communityId);
        show(next);
        if (next.entry.state === 'invited') setFailure('refused');
      } catch (readError) {
        if (isSessionExpired(readError)) return login();
        setFailure('refused');
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return { view, changes, pending, failure, online, accept, retry: refreshNow };
}
