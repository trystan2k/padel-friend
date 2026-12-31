import { createFileRoute, getRouteApi, useRouter } from '@tanstack/react-router';
import { ResultCorrectionPage } from '../features/matches/ResultCorrectionPage';
import { refreshRoute } from '../lib/refresh-route';

// No loader: match detail already read the match, its results and corrections, all server-side.
const match = getRouteApi('/_protected/matches/$eventId');

export const Route = createFileRoute('/_protected/matches/$eventId/results/$proposalId/correction')(
  {
    component: () => {
      const data = match.useLoaderData();
      const { eventId, proposalId } = Route.useParams();
      const router = useRouter();
      return (
        <ResultCorrectionPage
          key={proposalId}
          event={data.event}
          loadError={data.failed}
          proposalId={proposalId}
          proposals={data.proposals}
          proposalsError={data.proposalsError}
          corrections={data.corrections}
          onRefresh={() => refreshRoute(router)}
          onEnterScore={(amendmentId, groupNumber) =>
            router.navigate({
              to: '/matches/$eventId/record',
              params: { eventId },
              search: { correctionProposalId: proposalId, groupNumber, amendmentId }
            })
          }
        />
      );
    }
  }
);
