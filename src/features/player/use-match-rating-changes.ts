import { useCallback, useEffect, useRef, useState } from 'react';
import type { MatchEventRatingChanges, RatingErrorCode } from './rating-contracts';
import { ratingFailureCode } from './rating-view';
import { getMatchEventRatingChanges } from './rating.functions';

export type RatingChangesLoad =
  | { status: 'loading' }
  | { status: 'ready'; value: MatchEventRatingChanges }
  | { status: 'error'; code: RatingErrorCode };

/**
 * The stored level changes of an event. `revision` rejects a read older than a committed
 * correction. A new `refreshKey` reads again and keeps what is shown until the answer arrives;
 * null does not read at all.
 */
export function useMatchRatingChanges(
  eventId: string,
  { revision = 0, refreshKey = '' }: { revision?: number; refreshKey?: string | null } = {}
) {
  const [load, setLoad] = useState<RatingChangesLoad>({ status: 'loading' });
  const latest = useRef(0);

  const run = useCallback(async () => {
    const request = ++latest.current;
    let next: RatingChangesLoad;
    try {
      const response = await getMatchEventRatingChanges({ data: { event_id: eventId } });
      next =
        response.status === 'ok'
          ? response.value.revision >= revision
            ? { status: 'ready', value: response.value }
            : { status: 'error', code: 'stale_revision' }
          : { status: 'error', code: response.code };
    } catch (cause) {
      next = { status: 'error', code: ratingFailureCode(cause) };
    }
    if (request === latest.current) setLoad(next);
  }, [eventId, revision]);

  useEffect(() => {
    if (refreshKey !== null) void run();
  }, [run, refreshKey]);

  const retry = useCallback(() => {
    setLoad({ status: 'loading' });
    void run();
  }, [run]);

  return { load, retry };
}
