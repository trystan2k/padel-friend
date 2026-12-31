import { trackReads, type WithReadFailures } from '../../lib/read-failures';
import { isTransportFailure } from '../../lib/connectivity';
import type { MatchEventListItem, MatchEventListResult } from './match-contracts';
import { getMatchesChrome } from './matches-chrome.functions';
import type { MatchesChrome } from './matches-chrome.server';
import { listMatchEvents } from './matches.functions';
import type { MyMatchesLead } from './my-matches-model';
import { getMyMatches } from './my-matches.functions';
import { filtersOf, searchOf, type MatchListFilters, type MatchesSearch } from './matches-search';

export type MatchEntry = 'available' | 'my' | 'past';

const PAGE = 20;
const SUGGESTIONS = 2;

export type MatchListData = {
  /** The URL state this list was asked for. */
  requested: MatchesSearch;
  /** The filters it was read with: paging sends these, never the URL. */
  filters: MatchListFilters;
  items: MatchEventListItem[];
  cursor: string | null;
  asOf: string | null;
  failed: boolean;
  /** A read got no response: the page keeps what it showed before. */
  lost?: boolean;
  /** Offered when a filtered Available list is empty. */
  suggestions: MatchEventListItem[];
  /** My matches only: what comes first, also from later pages. */
  lead?: MyMatchesLead;
};

export type MatchesData = WithReadFailures & {
  chrome: MatchesChrome | null;
  list: MatchListData;
};

function read(entry: MatchEntry, filters: MatchListFilters, limit: number) {
  return listMatchEvents({
    data: {
      // Past reads its history elsewhere; its event list is what the caller organized only.
      entry: entry === 'past' ? 'organized_past' : entry,
      limit,
      ...(filters.community_id ? { community_id: filters.community_id } : {}),
      ...(filters.my_level ? { my_level: true } : {}),
      ...(filters.today ? { today: true } : {}),
      ...(filters.event_type ? { event_type: filters.event_type } : {})
    }
  });
}

/** Drops "Today" first, then the match type; the level and the community always stay. */
async function readSuggestions(filters: MatchListFilters): Promise<MatchEventListItem[]> {
  const wider: MatchListFilters[] = [];
  if (filters.today) wider.push({ ...filters, today: false });
  if (filters.event_type) wider.push({ ...filters, today: false, event_type: null });
  try {
    for (const attempt of wider) {
      const { items } = await read('available', attempt, SUGGESTIONS);
      if (items.length > 0) return items;
    }
  } catch {
    // The section is an offer: it is left out when it cannot be read.
  }
  return [];
}

/** My matches reads further than one page, so that its first sections are complete. */
async function readFirst(
  entry: MatchEntry,
  filters: MatchListFilters
): Promise<MatchEventListResult & { lead?: MyMatchesLead }> {
  if (entry !== 'my') return read(entry, filters, PAGE);
  const { reply, next, ...page } = await getMyMatches({
    data: filters.community_id ? { community_id: filters.community_id } : {}
  });
  return { ...page, lead: { reply, next } };
}

/** Chrome and first page of one tab, read in parallel. */
export async function loadMatches(entry: MatchEntry, search: MatchesSearch): Promise<MatchesData> {
  // Only Available has filters.
  const asked = filtersOf(entry === 'available' ? search : { community: search.community });
  let lost = false;
  const reads = trackReads();
  const missed = (key: string) => (error: unknown) => {
    lost ||= isTransportFailure(error);
    reads.caught(error, key);
    return null;
  };
  const list = (filters: MatchListFilters) => readFirst(entry, filters).catch(missed('list'));
  const [chrome, first] = await Promise.all([
    getMatchesChrome({ data: { community_id: asked.community_id } }).catch(missed('chrome')),
    list(asked)
  ]);
  const filters: MatchListFilters = {
    ...asked,
    community_id: chrome?.unavailable ? null : asked.community_id,
    // A player without a level has no "My level" filter, whatever the link says.
    my_level: asked.my_level && chrome?.level !== null
  };
  const narrowed =
    filters.community_id !== asked.community_id || filters.my_level !== asked.my_level;
  const page = narrowed ? await list(filters) : first;
  const items = page?.items ?? [];
  // A read the server could not finish leaves the communities unknown.
  reads.mark(chrome?.communities === null, 'chrome');
  return reads.done({
    chrome,
    list: {
      requested: searchOf(filtersOf(search)),
      filters,
      items,
      cursor: page?.next_cursor ?? null,
      asOf: page?.as_of ?? null,
      failed: !page,
      ...(lost ? { lost } : {}),
      ...(page?.lead ? { lead: page.lead } : {}),
      suggestions:
        entry === 'available' && page && items.length === 0 ? await readSuggestions(filters) : []
    }
  });
}
