import { useEffect, useState } from 'react';

const TICK_MS = 60_000;

/**
 * "Now" for result screens: the server's `as_of` on first render, so server and browser agree, then
 * moved on each minute by the time that passed here, never by the device's own date. A new `asOf`,
 * or a new `subject` (such as a corrected version), starts again from `asOf`.
 */
export function useResultClock(
  asOf: string,
  { subject = '', ticking = true }: { subject?: string; ticking?: boolean } = {}
): number {
  const key = `${subject}:${asOf}`;
  const [clock, setClock] = useState(() => ({ key, now: Date.parse(asOf) }));
  useEffect(() => {
    if (!ticking) return undefined;
    const seed = Date.parse(asOf);
    const observedAt = performance.now();
    const timer = setInterval(
      () => setClock({ key, now: seed + (performance.now() - observedAt) }),
      TICK_MS
    );
    return () => clearInterval(timer);
  }, [asOf, key, ticking]);
  return clock.key === key ? clock.now : Date.parse(asOf);
}
