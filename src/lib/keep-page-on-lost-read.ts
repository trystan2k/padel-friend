import type { AnyRoute, AnyRouter } from '@tanstack/react-router';
import { isTransportFailure } from './connectivity';

type Reread = {
  /** The address the re-read was asked for: a navigation's loads are not part of it. */
  href: string | undefined;
  failed: boolean;
  done: boolean;
};

/** The latest re-read of each router. */
const rereads = new WeakMap<object, Reread>();

/** Marks a re-read of `router`, to learn whether one of its reads failed. */
export function trackReread(router: { state?: { location?: { href: string } } }) {
  const reread: Reread = { href: router.state?.location?.href, failed: false, done: false };
  rereads.set(router, reread);
  return {
    /** False once a newer re-read replaced this one. */
    isLatest: () => rereads.get(router) === reread,
    /** Ends the tracking and tells whether a read failed. */
    end: () => {
      reread.done = true;
      return reread.failed;
    }
  };
}

type LoaderContext = {
  cause: string;
  params?: unknown;
  deps?: unknown;
  location?: { href: string };
};
type Loader = (context: LoaderContext) => unknown;
const isLoader = (value: unknown): value is Loader => typeof value === 'function';

const sameKey = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

const failuresOf = (data: unknown): string[] => {
  const keys: unknown =
    data && typeof data === 'object' ? Reflect.get(data, 'readFailures') : undefined;
  return Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : [];
};

/** `data` with the values shown before under every key whose read failed now, but not then. */
function withShownValues(data: object, failures: string[], shown: unknown) {
  if (!shown || typeof shown !== 'object') return data;
  const failedBefore = failuresOf(shown);
  if (failures.includes('*')) return failedBefore.length > 0 ? data : shown;
  const merged: Record<string, unknown> = { ...data };
  const still: string[] = [];
  for (const key of failures) {
    if (failedBefore.includes(key) || failedBefore.includes('*')) still.push(key);
    else merged[key] = Reflect.get(shown, key);
  }
  if (still.length > 0) merged.readFailures = still;
  else delete merged.readFailures;
  return merged;
}

/**
 * A re-read that fails keeps what the page showed, instead of replacing it (and anything typed in
 * it) with an error: all of it when a loader got no response, and value by value where a loader
 * reports a failed read (see read-failures). Only then, and only for the same page: a first read, a
 * navigation and an answer from the server, a refusal included, behave as usual. Browser only:
 * routes are shared between server requests.
 */
export function keepPageOnLostRead(router: Pick<AnyRouter, 'routesById' | 'state'>) {
  if (typeof document === 'undefined') return;
  const routes: AnyRoute[] = Object.values(router.routesById);
  for (const route of routes) {
    const load: unknown = route.options.loader;
    if (!isLoader(load)) continue;
    route.options.loader = async (context: LoaderContext) => {
      const reread = rereads.get(router);
      const own =
        reread && !reread.done && context.cause === 'stay' && context.location?.href === reread.href
          ? reread
          : undefined;
      const shown = (): unknown => {
        const match = router.state.matches.find((candidate) => candidate.routeId === route.id);
        return match &&
          sameKey(match.params, context.params) &&
          sameKey(match.loaderDeps, context.deps)
          ? match.loaderData
          : undefined;
      };
      let data: unknown;
      try {
        data = await load(context);
      } catch (error) {
        const kept = own && isTransportFailure(error) ? shown() : undefined;
        if (!own || kept === undefined) throw error;
        own.failed = true;
        return kept;
      }
      const failures = failuresOf(data);
      if (!own || failures.length === 0 || !data || typeof data !== 'object') return data;
      own.failed = true;
      return withShownValues(data, failures, shown());
    };
  }
}
