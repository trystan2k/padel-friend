import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { RecordMatchResultPage } from '../features/matches/RecordMatchResultPage';
import { getMatchEvent } from '../features/matches/matches.functions';
import {
  getMatchEventManagement,
  listMatchEventManagementParticipants
} from '../features/matches/match-management.functions';
import { listMatchEventRegistrations } from '../features/matches/match-registration.functions';
import { getMatchEventResultProposals } from '../features/matches/match-result.functions';
import { amendmentCandidateSubmitter } from '../features/matches/result-amendment-candidate';
import { loadResultCorrections } from '../features/matches/match-result.routes';
import { refreshRoute } from '../lib/refresh-route';
import { awaitNewerRead } from '../features/matches/awaiting-result-read';

export const Route = createFileRoute('/_protected/matches/$eventId/record')({
  validateSearch: (search: Record<string, unknown>) => {
    const groupNumber = Number(search.groupNumber);
    return {
      correctionProposalId:
        typeof search.correctionProposalId === 'string' ? search.correctionProposalId : undefined,
      ...(typeof search.amendmentId === 'string' ? { amendmentId: search.amendmentId } : {}),
      groupNumber: Number.isSafeInteger(groupNumber) && groupNumber > 0 ? groupNumber : undefined
    };
  },
  loader: async ({ params }) => {
    const data = { event_id: params.eventId };
    const eventRead = getMatchEvent({ data }).catch(() => null);
    const [event, management, roster, participants, proposals, corrections] = await Promise.all([
      eventRead,
      getMatchEventManagement({ data }).catch(() => null),
      listMatchEventRegistrations({ data }).catch(() => null),
      listMatchEventManagementParticipants({ data }).catch(() => null),
      getMatchEventResultProposals({ data }).catch(() => null),
      loadResultCorrections(
        params.eventId,
        eventRead.then((read) => (read?.status === 'ok' ? read.event.community_id : null))
      )
    ]);
    return {
      event: event?.status === 'ok' ? event.event : null,
      management: management?.status === 'ok' ? management.value : null,
      roster: roster?.status === 'ok' ? roster.entries : [],
      participants: participants?.status === 'ok' ? participants.value : [],
      proposals: proposals?.status === 'ok' ? proposals.value : [],
      corrections,
      loadError:
        event?.status !== 'ok' ||
        !roster ||
        roster.status === 'unavailable' ||
        participants?.status !== 'ok' ||
        !proposals ||
        (proposals.status === 'error' && proposals.code !== 'forbidden')
    };
  },
  component: () => {
    const loaded = Route.useLoaderData();
    // What a result was sent from stays on screen until the match opens: the read in between would
    // remount the page and drop its receipt.
    const [sentFrom, setSentFrom] = useState<typeof loaded | null>(null);
    const data = sentFrom ?? loaded;
    const search = Route.useSearch();
    const router = useRouter();
    const callerId = Route.useRouteContext({ select: (context) => context.authUserId });
    const amendment =
      data.corrections.amendments.find(
        (item) => item.amendment_id === search.amendmentId && item.can_submit_candidate
      ) ?? null;
    return (
      <RecordMatchResultPage
        key={`${data.event?.event_id}:${data.event?.as_of}`}
        {...data}
        callerId={callerId}
        amendment={amendment}
        onCorrect={amendment ? amendmentCandidateSubmitter(amendment) : undefined}
        correctionProposalId={search.correctionProposalId}
        initialGroup={search.groupNumber}
        onReload={() => refreshRoute(router)}
        onSent={async () => {
          setSentFrom(data);
          try {
            // The result is stored: a slow or failed read does not keep the sender here.
            await refreshRoute(router).catch(() => {
              if (data.event) awaitNewerRead(data.event);
            });
            if (data.event)
              await router.navigate({
                to: '/matches/$eventId',
                params: { eventId: data.event.event_id }
              });
          } finally {
            setSentFrom(null);
          }
        }}
      />
    );
  }
});
