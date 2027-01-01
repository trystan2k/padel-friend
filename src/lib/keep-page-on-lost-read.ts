import type { AnyRoute, AnyRouter } from '@tanstack/react-router';
import { isOffline } from './connectivity';
import { isReadFailure } from './read-failures';

type Reread = {
  /** The address the re-read was asked for: a navigation's loads are not part of it. */
  href: string | undefined;
  failed: boolean;
  done: boolean;
};

/** The latest re-read of each router. */
const rereads = new WeakMap<object, Reread>();

/** The latest re-read in this browser: a guard gets no router to look its own up by. */
let latest: Reread | undefined;

type ReadContext = { cause: string; location?: { href: string } };

/** `reread` when this read is one of its own, and not a navigation's or a preload's. */
const ownReread = (reread: Reread | undefined, { cause, location }: ReadContext) =>
  reread && !reread.done && cause === 'stay' && location?.href === reread.href ? reread : undefined;

/** For a guard that answered a failed read with what it knew: the running re-read failed. */
export function markRereadFailed(context: ReadContext) {
  const own = ownReread(latest, context);
  if (own) own.failed = true;
}

/** Marks a re-read of `router`, to learn whether one of its reads failed. */
export function trackReread(router: { state?: { location?: { href: string } } }) {
  const reread: Reread = { href: router.state?.location?.href, failed: false, done: false };
  rereads.set(router, reread);
  latest = reread;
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

type LoaderContext = ReadContext & {
  params?: unknown;
  deps?: unknown;
};
type Loader = (context: LoaderContext) => unknown;
const isLoader = (value: unknown): value is Loader => typeof value === 'function';

const sameKey = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

const listOf = (data: unknown, name: 'readFailures' | 'readKept'): string[] => {
  const entries: unknown = data && typeof data === 'object' ? Reflect.get(data, name) : undefined;
  return Array.isArray(entries) ? entries.filter((entry) => typeof entry === 'string') : [];
};

type Group = { keys: Set<string>; entries: string[] };

/** Failures that share a key become one group: their values only make sense together. */
function groupsOf(failures: string[]) {
  let groups: Group[] = [];
  for (const entry of failures) {
    const keys = entry.split('+');
    const joined = groups.filter((group) => keys.some((key) => group.keys.has(key)));
    groups = groups.filter((group) => !joined.includes(group));
    groups.push({
      keys: new Set([...keys, ...joined.flatMap((group) => [...group.keys])]),
      entries: [entry, ...joined.flatMap((group) => group.entries)]
    });
  }
  return groups;
}

/**
 * `data` with the values shown before for every group that has a new failure. A group whose reads
 * all failed before as well takes what arrived, so that one read failing for good does not freeze
 * the values beside it.
 */
function withShownValues(data: object, failures: string[], shown: unknown) {
  if (!shown || typeof shown !== 'object') return data;
  const failedBefore = listOf(shown, 'readFailures');
  if (failures.includes('*'))
    return failedBefore.length > 0 ? data : { ...shown, readKept: failures };
  const merged: Record<string, unknown> = { ...data };
  const still: string[] = [];
  const kept: string[] = [];
  for (const { keys, entries } of groupsOf(failures)) {
    if (entries.every((entry) => failedBefore.includes(entry))) {
      still.push(...entries);
      continue;
    }
    for (const key of keys) merged[key] = Reflect.get(shown, key);
    kept.push(...entries);
    // The values come with what was already wrong in them.
    still.push(...failedBefore.filter((entry) => entry.split('+').some((key) => keys.has(key))));
  }
  if (still.length > 0) merged.readFailures = still;
  else delete merged.readFailures;
  if (kept.length > 0) merged.readKept = kept;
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
      const own = ownReread(rereads.get(router), context);
      const shown = (): unknown => {
        const match = router.state.matches.find((candidate) => candidate.routeId === route.id);
        // An error screen's older data must not come back as a page.
        return match?.status === 'success' &&
          sameKey(match.params, context.params) &&
          sameKey(match.loaderDeps, context.deps)
          ? match.loaderData
          : undefined;
      };
      let data: unknown;
      try {
        data = await load(context);
      } catch (error) {
        const kept = own && isReadFailure(error) ? shown() : undefined;
        if (!own || kept === undefined) throw error;
        own.failed = true;
        // A bug in loader code can look like a lost request (`TypeError`): leave a trace of it.
        // Offline is expected, and says nothing.
        if (!isOffline()) console.warn('reread_failed', error);
        return kept;
      }
      const failures = listOf(data, 'readFailures');
      if (!own || failures.length === 0 || !data || typeof data !== 'object') return data;
      // Flagged out of date, but shown as answered.
      if (Reflect.get(data, 'readFinal') === true) return data;
      own.failed = true;
      return withShownValues(data, failures, shown());
    };
  }
}
