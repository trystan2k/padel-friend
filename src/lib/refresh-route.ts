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

/** How the latest read of each router hands its outcome to the one it replaces. */
const replace = new WeakMap<RefreshableRouter, (newer: Promise<void>) => void>();

/** Reads started in this same turn: a page with several readers reads its route once. */
const starting = new WeakMap<RefreshableRouter, Promise<void>>();

/**
 * Re-reads the route's data and settles once it is on screen. `sync`: a plain invalidate resolves
 * while the loaders still run, so the next read cancels them and a slow one never lands.
 *
 * Rejects when a read failed (the router itself resolves then) or after the deadline, so that no
 * reader or command waits for ever. The outcome flags the page's readers stale or fresh. A read past
 * its deadline is not aborted: it still shows if it arrives before the next one replaces it, and
 * then clears the flag. A read replaced by a newer one reports nothing and ends as the newer one
 * does. A read of a page that was left flags nothing on the next one.
 */
export function refreshRoute(router: RefreshableRouter): Promise<void> {
  const shared = starting.get(router);
  if (shared) return shared;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reread = trackReread(router);
  const address = router.state?.location?.href;
  const stillThere = () => router.state?.location?.href === address;
  let follow: (newer: Promise<void>) => void = () => undefined;
  const replaced = new Promise<void>((resolve, reject) => {
    follow = (newer) => {
      // The newer read has its own deadline.
      clearTimeout(timer);
      void newer.then(resolve, reject);
    };
  });
  const loaded = Promise.resolve(router.invalidate({ sync: true }))
    .then(() => {
      // The newer read decides, through `replaced`.
      if (!reread.isLatest()) return replaced;
      if (!stillThere()) return undefined;
      if (reread.end() || router.state?.matches.some((match) => match.status === 'error'))
        throw new Error('ROUTE_READ_FAILED');
      reportRouteRead(true);
      return undefined;
    })
    .finally(() => reread.end());
  const read = Promise.race([
    loaded,
    replaced,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('ROUTE_READ_TIMEOUT')), ROUTE_READ_DEADLINE_MS);
    })
  ])
    .catch((error: unknown) => {
      if (reread.isLatest() && stillThere()) {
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
  replace.get(router)?.(read);
  replace.set(router, follow);
  starting.set(router, read);
  queueMicrotask(() => starting.delete(router));
  return read;
}
