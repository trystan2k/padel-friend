import { useSyncExternalStore } from 'react';

const subscribe = () => () => undefined;
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const unknownZone = () => null;

/** The browser's time zone; null on the server and during hydration, so both render the same. */
export function usePlayerZone(): string | null {
  return useSyncExternalStore(subscribe, browserZone, unknownZone);
}
