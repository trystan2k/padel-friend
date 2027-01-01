import { createFileRoute, getRouteApi, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { managementUnavailableReason } from '../features/matches/MatchManagementUnavailable';
import { MatchUnavailable } from '../features/matches/MatchReadFailure';
import { PlaceRequestsPage } from '../features/matches/PlaceRequestsPage';
import { PlaceRequestsLoadError } from '../features/matches/PlaceRequestsStates';
import { refreshRoute } from '../lib/refresh-route';

// No loader: match detail already read the match, its roster and the organizer's queue.
const match = getRouteApi('/_protected/matches/$eventId');

/** Reasons after which no request of the match can be answered. Closing keeps the page. */
const ENDED = new Set(['cancelled', 'started', 'result_protected']);

function PlaceRequests() {
  const { eventId } = match.useParams();
  const data = match.useLoaderData();
  const router = useRouter();
  const [retried, setRetried] = useState(false);
  const refresh = () => refreshRoute(router);

  if (data.failed || data.queueFailed)
    return (
      <PlaceRequestsLoadError
        eventId={eventId}
        onRetry={() => {
          setRetried(true);
          return refresh();
        }}
      />
    );
  // Organizer only, as the server says. Anybody else learns nothing about the requests.
  if (!data.event || !data.isCreator || !data.queue)
    return <MatchUnavailable loadError={false} onRetry={refresh} />;
  const reason = managementUnavailableReason(data.eventManagement);
  return (
    <PlaceRequestsPage
      key={data.event.event_id}
      event={data.event}
      queue={data.queue}
      roster={data.roster}
      registration={data.registration}
      unavailable={reason && ENDED.has(reason) ? reason : null}
      retried={retried}
    />
  );
}

export const Route = createFileRoute('/_protected/matches/$eventId/requests')({
  component: PlaceRequests
});
