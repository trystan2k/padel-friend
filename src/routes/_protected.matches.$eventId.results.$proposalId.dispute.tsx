import { createFileRoute, getRouteApi, useRouter } from '@tanstack/react-router';
import { DisputeDecisionPage } from '../features/matches/DisputeDecisionPage';
import { refreshRoute } from '../lib/refresh-route';

// No loader: match detail already read the match, its results and the admin flag, all server-side.
const match = getRouteApi('/_protected/matches/$eventId');

export const Route = createFileRoute('/_protected/matches/$eventId/results/$proposalId/dispute')({
  component: () => {
    const data = match.useLoaderData();
    const { eventId, proposalId } = Route.useParams();
    const router = useRouter();
    return (
      <DisputeDecisionPage
        key={proposalId}
        event={data.event}
        loadError={data.failed}
        proposalId={proposalId}
        proposals={data.proposals}
        proposalsError={data.proposalsError}
        corrections={data.corrections}
        // Waits for the read: a background reload would open the match on the cached dispute.
        onRefresh={() => refreshRoute(router)}
        onSettled={(decision) =>
          router.navigate({
            to: '/matches/$eventId',
            params: { eventId },
            replace: true,
            state: { disputeSettled: decision }
          })
        }
      />
    );
  }
});
