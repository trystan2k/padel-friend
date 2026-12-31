import { useSyncExternalStore } from 'react';

/**
 * A stored command whose re-read failed or timed out leaves the old actions on screen. Per match,
 * this keeps the `as_of` the command was sent from: data read no later than that is still the old
 * one, on any route. The next successful read is newer and releases the actions by itself.
 */
const sentFrom = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function awaitNewerRead(match: { event_id: string; as_of: string }) {
  sentFrom.set(match.event_id, match.as_of);
  for (const listener of listeners) listener();
}

/** Tests share one module instance: each starts with nothing held. */
export function forgetAwaitedReads() {
  sentFrom.clear();
}

export function useAwaitingRead(eventId: string, asOf: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => {
      const held = sentFrom.get(eventId);
      return held !== undefined && Date.parse(asOf) <= Date.parse(held);
    },
    () => false
  );
}
