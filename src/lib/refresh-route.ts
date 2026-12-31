import type { AnyRouter } from '@tanstack/react-router';

/** How long one read of a route's data may take before its caller stops waiting. */
export const ROUTE_READ_DEADLINE_MS = 15_000;

type RefreshableRouter = {
  invalidate: AnyRouter['invalidate'];
  clearCache?: AnyRouter['clearCache'];
  state?: { matches: ReadonlyArray<{ status: string }> };
};

/**
 * Re-reads the route's data and settles once it is on screen. `sync`: a plain invalidate resolves
 * while the loaders still run, so the next read cancels them and a slow one never lands.
 *
 * Rejects when a loader failed (the router itself resolves then) or after the deadline, so that no
 * refresh loop or command waits for ever. A read past its deadline is not aborted: it still shows
 * if it arrives before the next one replaces it.
 */
export function refreshRoute(router: RefreshableRouter): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = Promise.race([
    Promise.resolve(router.invalidate({ sync: true })).then(() => {
      if (router.state?.matches.some((match) => match.status === 'error'))
        throw new Error('ROUTE_READ_FAILED');
    }),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('ROUTE_READ_TIMEOUT')), ROUTE_READ_DEADLINE_MS);
    })
  ])
    .catch((error: unknown) => {
      // A preload that finished before this read may hold older facts than the screen: without the
      // read, opening its page would show them.
      router.clearCache?.({ filter: (match) => match.preload });
      throw error;
    })
    .finally(() => clearTimeout(timer));
  // Buttons call this without waiting: a failed read must not surface as an unhandled rejection.
  read.catch(() => undefined);
  return read;
}
