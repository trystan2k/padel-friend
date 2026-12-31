import { useSyncExternalStore } from 'react';
import { useRefreshFailure } from '../../components/RefreshStatusProvider';

/**
 * A stored command whose re-read failed or timed out leaves the old actions on screen. Per match,
 * this keeps the `as_of` on screen when the command was answered: data read no later than that may
 * still be the old one, on any route. Held actions flag the page stale; the next successful read is
 * newer and releases them by itself. Nothing older can land after it: the router drops loads in flight when a re-read starts.
 */
const heldAt = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function awaitNewerRead(match: { event_id: string; as_of: string }) {
  heldAt.set(match.event_id, match.as_of);
  for (const listener of listeners) listener();
}

/** Tests share one module instance: each starts with nothing held. */
export function forgetAwaitedReads() {
  heldAt.clear();
}

export function useAwaitingRead(eventId: string, asOf: string): boolean {
  const awaiting = useSyncExternalStore(
    subscribe,
    () => {
      const held = heldAt.get(eventId);
      return held !== undefined && Date.parse(asOf) <= Date.parse(held);
    },
    () => false
  );
  useRefreshFailure(awaiting ? 'stale' : 'fresh');
  return awaiting;
}
