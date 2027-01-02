import { useEffect, useRef, useState } from 'react';
import { SKIPPED } from '../../lib/authoritative-refresh';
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
  const [view, setView] = useState(initial);
  /** How often the status changed on this page. */
  const [changes, setChanges] = useState(0);
  const [pending, setPending] = useState(false);
  /** `unconfirmed`: no answer. `refused`: the server said no and the invitation is still open. */
  const [failure, setFailure] = useState<'unconfirmed' | 'refused' | null>(null);
  const online = useOnline();
  const busy = useRef(false);
  /** Counts the answers sent, so that a read started before one cannot undo it. */
  const answers = useRef(0);
  const state = useRef(initial.entry.state);
  const { communityId } = initial;
  useUpdateGuard(pending || failure === 'unconfirmed');

  function show(next: CommunityEntryView) {
    if (next.entry.state !== state.current) setChanges((count) => count + 1);
    state.current = next.entry.state;
    setView(next);
  }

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
              ? { state: 'active', name: entry.name, inviter_name: entry.inviter_name }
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
