import { createFileRoute, getRouteApi, useRouter, useRouterState } from '@tanstack/react-router';
import { MatchPlayersPage } from '../features/matches/MatchPlayersPage';

// No loader: match detail already read the match, its roster and the organizer's players.
const match = getRouteApi('/_protected/matches/$eventId');

export const Route = createFileRoute('/_protected/matches/$eventId/players')({
  component: () => {
    const data = match.useLoaderData();
    const { eventId } = match.useParams();
    const hash = useRouterState({ select: (state) => state.location.hash });
    const router = useRouter();
    return (
      <MatchPlayersPage
        eventId={eventId}
        event={data.event}
        loadError={data.failed}
        onRetry={() => router.invalidate()}
        registration={data.registration}
        registrationError={data.registrationFailed}
        roster={data.roster}
        managementParticipants={data.managementParticipants}
        managementError={data.managementError}
        management={data.eventManagement}
        hash={hash}
      />
    );
  }
});
