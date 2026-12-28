import { useEffect, useState } from 'react';
import type { MatchEntry, MatchListData } from './load-matches';
import { listMatchEvents } from './matches.functions';
import { searchKey } from './matches-search';

type Listing = {
  source: MatchListData;
  shown: MatchListData;
  generation: number;
  /** Pages added with "Load more". */
  extraPages: number;
  loadError: boolean;
  /** Set when a new choice has arrived, for the announcement. */
  announce: number | null;
};

const isOffline = () => typeof navigator !== 'undefined' && !navigator.onLine;

const seed = (source: MatchListData): Listing => ({
  source,
  shown: source,
  generation: 0,
  extraPages: 0,
  loadError: false,
  announce: null
});

function receive(previous: Listing, source: MatchListData): Listing {
  const sameChoice = searchKey(source.requested) === searchKey(previous.shown.requested);
  // A failed re-read keeps the list the player has. After a new choice the old list would break
  // the chips, so it stays only offline, where the chips go back to it.
  if (source.failed && !previous.shown.failed && (sameChoice || isOffline()))
    return { ...previous, source, loadError: !isOffline() };
  return {
    source,
    shown: source,
    generation: previous.generation + 1,
    extraPages: 0,
    loadError: false,
    announce: sameChoice || source.failed ? null : source.items.length
  };
}

/** One list with its pages: one `as_of` for all of them, stale pages dropped. */
export function useMatchListing(
  entry: Exclude<MatchEntry, 'past'> | 'organized_past',
  source: MatchListData
) {
  const [stored, setListing] = useState(() => seed(source));
  const listing = stored.source === source ? stored : receive(stored, source);
  if (listing !== stored) setListing(listing);
  const { shown } = listing;
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const online = () => setOffline(false);
    const offlineEvent = () => setOffline(true);
    if (typeof window === 'undefined') return undefined;
    window.addEventListener('online', online);
    window.addEventListener('offline', offlineEvent);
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
    setListing((previous) => ({ ...previous, loadError: false }));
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
        previous.generation === version ? { ...previous, loadError: true } : previous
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
    /** True when the tap cannot reach the server; the offline notice then shows. */
    blocked: () => {
      const now = isOffline();
      setOffline(now);
      return now;
    },
    loadError: listing.loadError,
    extraPages: listing.extraPages,
    announce: listing.announce,
    loadMore
  };
}

export type MatchListing = ReturnType<typeof useMatchListing>;
