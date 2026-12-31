import { useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useHoldPageReread } from '../../lib/page-reread';
import type { MatchEntry, MatchListData } from './load-matches';
import { listMatchEvents } from './matches.functions';
import { searchKey } from './matches-search';

type Listing = {
  source: MatchListData;
  /** The last read of the route, also one that got no response and left `source` in place. */
  latest: MatchListData;
  shown: MatchListData;
  generation: number;
  /** Pages added with "Load more". */
  extraPages: number;
  /** Which read failed, so that Retry repeats that one. */
  loadError: 'page' | 'refresh' | null;
  /** Set when a new choice has arrived, for the announcement. */
  announce: number | null;
  /** True while a page is being loaded. */
  loading: boolean;
  /** A re-read asked for on purpose is on its way: it replaces the pages. */
  rereading: boolean;
};

const isOffline = () => typeof navigator !== 'undefined' && !navigator.onLine;

const seed = (source: MatchListData, latest: MatchListData): Listing => ({
  source,
  latest,
  shown: source,
  generation: 0,
  extraPages: 0,
  loadError: null,
  announce: null,
  loading: false,
  rereading: false
});

function receive(previous: Listing, source: MatchListData): Listing {
  const sameChoice = searchKey(source.requested) === searchKey(previous.shown.requested);
  // A background re-read of the same choice would drop the pages added with "Load more".
  if (sameChoice && !previous.rereading && (previous.loading || previous.extraPages > 0))
    return { ...previous, source };
  // A failed re-read keeps the list the player has. After a new choice the old list would break
  // the chips, so it stays only offline, where the chips go back to it.
  if (source.failed && !previous.shown.failed && (sameChoice || isOffline()))
    return { ...previous, source, rereading: false, loadError: isOffline() ? null : 'refresh' };
  return {
    source,
    latest: previous.latest,
    shown: source,
    generation: previous.generation + 1,
    extraPages: 0,
    loadError: null,
    announce: sameChoice || source.failed ? null : source.items.length,
    loading: previous.loading,
    rereading: false
  };
}

/** A read that got no response ends a deliberate re-read: nothing more is coming from it. */
function finish(previous: Listing, latest: MatchListData): Listing {
  if (previous.latest === latest) return previous;
  return { ...previous, latest, rereading: previous.rereading && !latest.lost };
}

/** One list with its pages: one `as_of` for all of them, stale pages dropped. */
export function useMatchListing(
  entry: Exclude<MatchEntry, 'past'> | 'organized_past',
  source: MatchListData,
  latest: MatchListData
) {
  const [stored, setListing] = useState(() => seed(source, latest));
  const received = stored.source === source ? stored : receive(stored, source);
  const listing = finish(received, latest);
  if (listing !== stored) setListing(listing);
  const { shown, loading } = listing;
  const router = useRouter();
  // A new read keeps the loaded pages, so the list cannot be brought up to date behind them.
  useHoldPageReread(listing.extraPages > 0);
  const [offline, setOffline] = useState(false);
  const setLoading = (next: boolean) => setListing((previous) => ({ ...previous, loading: next }));

  /** Reads the route again on purpose. False when that failed. */
  async function reread(): Promise<boolean> {
    setListing((previous) => ({ ...previous, rereading: true }));
    try {
      await router.invalidate();
      return true;
    } catch {
      setListing((previous) => ({ ...previous, rereading: false }));
      return false;
    }
  }

  useEffect(() => {
    const online = () => setOffline(false);
    const offlineEvent = () => setOffline(true);
    if (typeof window === 'undefined') return undefined;
    window.addEventListener('online', online);
    window.addEventListener('offline', offlineEvent);
    // The connection can drop before this listens: the event is then never heard.
    if (isOffline()) offlineEvent();
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offlineEvent);
    };
  }, []);

  async function loadMore() {
    if (!shown.cursor || loading || (offline && isOffline())) return;
    const version = listing.generation;
    const { community_id, my_level, today, event_type } = shown.filters;
    setLoading(true);
    setListing((previous) => ({ ...previous, loadError: null }));
    try {
      const result = await listMatchEvents({
        data: {
          entry,
          cursor: shown.cursor,
          limit: 20,
          as_of: shown.asOf,
          ...(community_id ? { community_id } : {}),
          ...(my_level ? { my_level } : {}),
          ...(today ? { today } : {}),
          ...(event_type ? { event_type } : {})
        }
      });
      setListing((previous) =>
        previous.generation === version
          ? {
              ...previous,
              shown: {
                ...previous.shown,
                items: [...previous.shown.items, ...result.items],
                cursor: result.next_cursor
              },
              extraPages: previous.extraPages + 1
            }
          : previous
      );
      setOffline(false);
    } catch {
      setListing((previous) =>
        previous.generation === version ? { ...previous, loadError: 'page' } : previous
      );
      setOffline(isOffline());
    } finally {
      setLoading(false);
    }
  }

  return {
    ...shown,
    loading,
    offline,
    /** The last read got no response, so the page says that it shows saved results. */
    stale: listing.latest !== listing.source,
    /** True when the tap cannot reach the server; the offline notice then shows. */
    blocked: () => {
      const now = isOffline();
      setOffline(now);
      return now;
    },
    loadError: listing.loadError,
    extraPages: listing.extraPages,
    announce: listing.announce,
    loadMore,
    reread
  };
}

export type MatchListing = ReturnType<typeof useMatchListing>;
