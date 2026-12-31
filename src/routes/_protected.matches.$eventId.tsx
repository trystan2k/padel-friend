import {
  createFileRoute,
  Outlet,
  useChildMatches,
  useRouter,
  useRouterState
} from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import type { SettledDecision } from '../features/matches/DisputeDecisionPage';
import { MatchDetailPage } from '../features/matches/MatchDetailPage';
import { rosterMissing } from '../features/matches/match-detail-model';
import { getMatchEvent } from '../features/matches/matches.functions';
import {
  getMyMatchRegistration,
  listMatchEventRegistrations,
  listMatchEventRegistrationRequests
} from '../features/matches/match-registration.functions';
import { getMyPlayerProfile } from '../features/player/player.functions';
import {
  getMyMembershipTimeline,
  getPublicCommunity
} from '../features/community/community.functions';
import type { MatchCommunity } from '../features/matches/MatchCommunityJoin';
import type { MatchEventDetail } from '../features/matches/match-contracts';
import { getMyMatchInvitation } from '../features/matches/match-invitation.functions';
import {
  getMatchEventManagement,
  listMatchEventManagementParticipants
} from '../features/matches/match-management.functions';
import {
  loadMatchResultProposals,
  loadResultCorrections
} from '../features/matches/match-result.routes';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set by the dispute page, so the match can say what was decided. */
    disputeSettled?: SettledDecision;
  }
}

export async function loadMatchDetail(eventId: string) {
  try {
    const result = await getMatchEvent({ data: { event_id: eventId } });
    if (result.status === 'ok') return { event: result.event, failed: false };
    return { event: null, failed: result.status === 'error' };
  } catch {
    return { event: null, failed: true };
  }
}

// The caller's own registration DTO is loaded separately from the flat T04
// event projection so the flat primitive decoder stays intact.
export async function loadMatchRegistration(eventId: string) {
  try {
    const result = await getMyMatchRegistration({ data: { event_id: eventId } });
    if (result.status === 'ok')
      return { registration: result.registration, registrationFailed: false };
    return { registration: null, registrationFailed: true };
  } catch {
    return { registration: null, registrationFailed: true };
  }
}

// Creator-only pending queue. The server returns no rows to non-creators, so
// callers without permission never receive a queue payload.
export async function loadMatchRequestQueue(eventId: string) {
  try {
    const result = await listMatchEventRegistrationRequests({ data: { event_id: eventId } });
    if (result.status === 'ok') return { queue: result.queue, queueFailed: false };
    return { queue: null, queueFailed: result.status === 'unavailable' };
  } catch {
    return { queue: null, queueFailed: true };
  }
}

// Accepted-roster read. The RPC is gated by event readability, so a caller who
// cannot read the event (or a malformed payload) degrades to an absent roster
// rather than throwing; the panel falls back to its own placement row. A failed
// read is flagged, so it is never shown as a match without players.
export async function loadMatchRoster(
  eventId: string,
  event: Parameters<typeof rosterMissing>[1] = null
) {
  const unavailable = { roster: null, rosterUnavailable: true };
  try {
    const result = await listMatchEventRegistrations({ data: { event_id: eventId } });
    if (result.status === 'unavailable') return unavailable;
    const roster = result.status === 'ok' ? result.entries : [];
    return rosterMissing(roster, event) ? unavailable : { roster, rosterUnavailable: false };
  } catch {
    return unavailable;
  }
}

// Best-effort caller rating for the "Level range … · You: …" caption. An
// un-onboarded caller simply renders the range without the caller figure.
export async function loadCallerLevel() {
  try {
    const profile = await getMyPlayerProfile();
    return typeof profile.display_level === 'number' ? profile.display_level : null;
  } catch {
    return null;
  }
}

/**
 * The community of a members-only match, read only while the caller could still join it and the
 * match. A pending or inactive membership outlives a reload, so it comes from the server.
 */
export async function loadMatchCommunity(
  event: Pick<MatchEventDetail, 'community_id' | 'caller_eligibility' | 'registration_open'> | null
): Promise<MatchCommunity | null> {
  if (event?.caller_eligibility !== 'ranked_members_only' || !event.registration_open) return null;
  try {
    const data = { community_id: event.community_id };
    const [community, timeline] = await Promise.all([
      getPublicCommunity({ data }),
      getMyMembershipTimeline({ data: { ...data, offset: 0, limit: 50 } })
    ]);
    const has = (status: 'pending' | 'inactive') =>
      timeline.intervals.some((interval) => interval.status === status);
    return {
      status: 'ok',
      community,
      membership: has('pending') ? 'pending' : has('inactive') ? 'inactive' : null
    };
  } catch {
    return { status: 'error' };
  }
}

/** The address result notifications use. A wrong value is ignored. */
export function validateResultSearch(search: Record<string, unknown>) {
  const positive = (value: unknown) =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
  const group = positive(search.result_group);
  const version = positive(search.result_version);
  const proposal = search.result_proposal;
  return {
    ...(group !== undefined && { result_group: group }),
    ...(typeof proposal === 'string' &&
      /^[0-9a-f-]{36}$/i.test(proposal) && { result_proposal: proposal }),
    ...(version !== undefined && { result_version: version })
  };
}

export const Route = createFileRoute('/_protected/matches/$eventId')({
  validateSearch: validateResultSearch,
  loader: async ({ params }) => {
    // Read the edit version BEFORE its draft facts. A mutation between reads
    // can then only make the version stale (explicit conflict), never pair old
    // facts with a newer version and silently overwrite an intervening edit.
    const capabilities = await getMatchEventManagement({
      data: { event_id: params.eventId }
    }).catch(() => null);
    const detail = await loadMatchDetail(params.eventId);
    const registration = await loadMatchRegistration(params.eventId);
    const eventManagement = capabilities?.status === 'ok' ? capabilities.value : null;
    const isCreator = eventManagement?.is_organizer === true;
    const [
      callerLevel,
      requestQueue,
      roster,
      invitation,
      management,
      resultProposals,
      corrections,
      community
    ] = await Promise.all([
      loadCallerLevel(),
      isCreator
        ? loadMatchRequestQueue(params.eventId)
        : Promise.resolve({ queue: null, queueFailed: false }),
      loadMatchRoster(params.eventId, detail.event),
      getMyMatchInvitation({ data: { event_id: params.eventId } }).catch(() => ({
        status: 'unavailable' as const
      })),
      isCreator
        ? listMatchEventManagementParticipants({ data: { event_id: params.eventId } }).catch(
            () => ({ status: 'error' as const })
          )
        : Promise.resolve(null),
      loadMatchResultProposals(params.eventId),
      loadResultCorrections(params.eventId, detail.event?.community_id ?? null),
      loadMatchCommunity(detail.event)
    ]);
    return {
      ...detail,
      ...registration,
      isCreator,
      eventManagement,
      proposals: resultProposals.proposals,
      proposalsError: resultProposals.proposalsError,
      proposalsForbidden: resultProposals.proposalsForbidden,
      corrections,
      community,
      callerLevel,
      ...requestQueue,
      ...roster,
      invitation: invitation.status === 'ok' ? invitation.invitation : null,
      managementParticipants: management?.status === 'ok' ? management.value : [],
      managementError: management !== null && management.status !== 'ok'
    };
  },
  component: () => {
    const data = Route.useLoaderData();
    const search = Route.useSearch();
    const router = useRouter();
    const hasChild = useChildMatches({ select: (matches) => matches.length > 0 });
    const eventId = data.event?.event_id;
    const arrived = useRouterState({ select: (state) => state.location.state.disputeSettled });
    const [settled, setSettled] = useState(arrived);
    // One or the other: both on one render would set the state back and forth for ever.
    if (hasChild) {
      if (settled) setSettled(undefined);
    } else if (arrived && arrived !== settled) setSettled(arrived);
    // Dropped from history once read, so a reload does not say it again.
    useEffect(() => {
      if (arrived && !hasChild && eventId)
        void router.navigate({
          to: '/matches/$eventId',
          params: { eventId },
          replace: true,
          state: {},
          resetScroll: false
        });
    }, [arrived, hasChild, eventId, router]);
    if (hasChild) return <Outlet />;
    return (
      <MatchDetailPage
        event={data.event}
        loadError={data.failed}
        // Awaitable so the result freshness loop observes slow and failed reloads. `sync`, or it
        // resolves before the data is in and the next read cancels this one.
        onRetry={() => router.invalidate({ sync: true })}
        registration={data.registration}
        registrationError={data.registrationFailed}
        callerLevel={data.callerLevel}
        isCreator={data.isCreator}
        management={data.eventManagement}
        queue={data.queue}
        queueError={data.queueFailed}
        roster={data.roster}
        community={data.community}
        invitation={data.invitation}
        managementParticipants={data.managementParticipants}
        managementError={data.managementError}
        proposals={data.proposals}
        proposalsError={data.proposalsError}
        proposalsForbidden={data.proposalsForbidden}
        corrections={data.corrections}
        disputeSettled={settled}
        selectedResultGroup={search.result_group}
      />
    );
  }
});
