import type { AnyRouter } from '@tanstack/react-router';
import { reportRouteRead } from './authoritative-refresh';
import { trackReread } from './keep-page-on-lost-read';

/** How long one read of a route's data may take before its caller stops waiting. */
export const ROUTE_READ_DEADLINE_MS = 15_000;

type RefreshableRouter = {
  invalidate: AnyRouter['invalidate'];
  clearCache?: AnyRouter['clearCache'];
  state?: { matches: ReadonlyArray<{ status: string }>; location?: { href: string } };
};

/** Reads started in this same turn: a page with several readers reads its route once. */
const starting = new WeakMap<RefreshableRouter, Promise<void>>();

/**
 * Re-reads the route's data and settles once it is on screen. `sync`: a plain invalidate resolves
 * while the loaders still run, so the next read cancels them and a slow one never lands.
 *
 * Rejects when a read failed (the router itself resolves then) or after the deadline, so that no
 * reader or command waits for ever. The outcome flags the page's readers stale or fresh. A read past
 * its deadline is not aborted: it still shows if it arrives before the next one replaces it, and
 * then clears the flag. A read replaced by a newer one reports nothing: the newer one does.
 */
export function refreshRoute(router: RefreshableRouter): Promise<void> {
  const shared = starting.get(router);
  if (shared) return shared;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reread = trackReread(router);
  const loaded = Promise.resolve(router.invalidate({ sync: true }))
    .then(() => {
      if (!reread.isLatest()) return;
      if (reread.end() || router.state?.matches.some((match) => match.status === 'error'))
        throw new Error('ROUTE_READ_FAILED');
      reportRouteRead(true);
    })
    .finally(() => reread.end());
  const read = Promise.race([
    loaded,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('ROUTE_READ_TIMEOUT')), ROUTE_READ_DEADLINE_MS);
    })
  ])
    .catch((error: unknown) => {
      if (reread.isLatest()) {
        reportRouteRead(false);
        // A preload that finished before this read may hold older facts than the screen: without
        // the read, opening its page would show them.
        router.clearCache?.({ filter: (match) => match.preload });
      }
      throw error;
    })
    .finally(() => clearTimeout(timer));
  // Buttons call this without waiting: a failed read must not surface as an unhandled rejection.
  read.catch(() => undefined);
  starting.set(router, read);
  queueMicrotask(() => starting.delete(router));
  return read;
}
