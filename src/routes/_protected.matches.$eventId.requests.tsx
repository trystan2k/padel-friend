import { createFileRoute, getRouteApi, useRouter } from '@tanstack/react-router';
import { MatchUnavailable } from '../features/matches/MatchReadFailure';
import { PlaceRequestsPage } from '../features/matches/PlaceRequestsPage';
import { refreshRoute } from '../lib/refresh-route';

// No loader: match detail already read the match, its roster and the organizer's queue.
const match = getRouteApi('/_protected/matches/$eventId');

export const Route = createFileRoute('/_protected/matches/$eventId/requests')({
  component: () => {
    const data = match.useLoaderData();
    const router = useRouter();
    // Organizer only, as the server says. Anybody else learns nothing about the requests.
    if (!data.event || !data.isCreator || !data.queue)
      return (
        <MatchUnavailable
          loadError={data.failed || (data.isCreator && data.queueFailed)}
          onRetry={() => refreshRoute(router)}
        />
      );
    return (
      <PlaceRequestsPage
        key={data.event.event_id}
        event={data.event}
        queue={data.queue}
        roster={data.roster}
        registration={data.registration}
      />
    );
  }
});
