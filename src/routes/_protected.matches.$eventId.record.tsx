import { createFileRoute, useRouter } from '@tanstack/react-router';
import { RecordMatchResultPage } from '../features/matches/RecordMatchResultPage';
import { getMatchEvent } from '../features/matches/matches.functions';
import {
  getMatchEventManagement,
  listMatchEventManagementParticipants
} from '../features/matches/match-management.functions';
import { listMatchEventRegistrations } from '../features/matches/match-registration.functions';
import { getMatchEventResultProposals } from '../features/matches/match-result.functions';
import { amendmentCandidateSubmitter } from '../features/matches/result-amendment-candidate';
import { getResultAmendments } from '../features/matches/result-amendment.functions';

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
    const [event, management, roster, participants, proposals, amendments] = await Promise.all([
      getMatchEvent({ data }).catch(() => null),
      getMatchEventManagement({ data }).catch(() => null),
      listMatchEventRegistrations({ data }).catch(() => null),
      listMatchEventManagementParticipants({ data }).catch(() => null),
      getMatchEventResultProposals({ data }).catch(() => null),
      getResultAmendments({ data }).catch(() => null)
    ]);
    return {
      event: event?.status === 'ok' ? event.event : null,
      management: management?.status === 'ok' ? management.value : null,
      roster: roster?.status === 'ok' ? roster.entries : [],
      participants: participants?.status === 'ok' ? participants.value : [],
      proposals: proposals?.status === 'ok' ? proposals.value : [],
      amendments: amendments?.status === 'ok' ? amendments.value : [],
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
    const data = Route.useLoaderData();
    const search = Route.useSearch();
    const router = useRouter();
    const callerId = Route.useRouteContext({ select: (context) => context.authUserId });
    const { amendments, ...pageData } = data;
    const amendment =
      amendments.find(
        (item) => item.amendment_id === search.amendmentId && item.can_submit_candidate
      ) ?? null;
    return (
      <RecordMatchResultPage
        key={`${data.event?.event_id}:${data.event?.as_of}`}
        {...pageData}
        callerId={callerId}
        amendment={amendment}
        onCorrect={amendment ? amendmentCandidateSubmitter(amendment) : undefined}
        correctionProposalId={search.correctionProposalId}
        initialGroup={search.groupNumber}
        onReload={() => void router.invalidate()}
        onSent={async () => {
          await router.invalidate();
          if (data.event)
            await router.navigate({
              to: '/matches/$eventId',
              params: { eventId: data.event.event_id }
            });
        }}
      />
    );
  }
});
