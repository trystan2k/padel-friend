import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';

/** What Match detail knows of the requests: how many wait and how many were answered. */
export type PlaceRequestCounts = { open: number; answered: number };

/**
 * The organizer's way from the match to its place requests (frames fRHJZ and YpxUC). Without
 * `counts` the read failed: the row stays, and the requests page offers the retry.
 */
export function PlaceRequestsEntry({
  eventId,
  counts,
  waiting
}: {
  eventId: string;
  counts: PlaceRequestCounts | null;
  /** Requests are open and can still be answered: the row asks for it. */
  waiting: boolean;
}) {
  const { t } = useTranslation();
  const meta = waiting
    ? t('matchRegistration.requests.entry.waiting')
    : counts?.open === 0
      ? t('matchRegistration.requests.entry.allAnswered')
      : undefined;
  return (
    <ListCard>
      <ListRow
        icon="user-check"
        tone={waiting ? 'amber' : 'neutral'}
        title={
          waiting
            ? t('matchRegistration.requests.entry.count', { count: counts?.open ?? 0 })
            : t('matchRegistration.requests.title')
        }
        meta={meta}
        render={<Link to="/matches/$eventId/requests" params={{ eventId }} />}
      />
    </ListCard>
  );
}
