import { useEffect, useRef, useState } from 'react';
import { listPublicCommunities } from './community.functions';
import type { DiscoveredCommunity, PublicCommunity } from './community.validators';

type JoinPolicy = PublicCommunity['join_policy'];

export type ListedCommunity = PublicCommunity & Partial<Pick<DiscoveredCommunity, 'relation'>>;

export type DiscoveryPage = {
  communities: ListedCommunity[];
  next_offset: number | null;
  failed: boolean;
};

export const isSessionExpired = (error: unknown): boolean =>
  error instanceof Error && error.message === 'UNAUTHENTICATED';

type DiscoveryOptions = {
  /** The search text in the address. */
  query: string;
  /** The create view is open on the same address: nothing is searched. */
  creating: boolean;
  joinPolicy?: JoinPolicy;
  /** The first page, as the route loader read it for this address. */
  data: DiscoveryPage;
  /** Replaces the history entry with the address of this search text. */
  onSearch: (query: string) => void;
  onExpired: () => void;
};

/** The search field, the pages of results and the rules for late answers. */
export function useCommunityDiscovery({
  query,
  creating,
  joinPolicy,
  data,
  onSearch,
  onExpired
}: DiscoveryOptions) {
  const [draft, setDraft] = useState(query);
  const [more, setMore] = useState<{
    query: string;
    source: DiscoveryPage;
    page: DiscoveryPage;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<{ query: string; source: DiscoveryPage } | null>(null);
  const requestVersion = useRef(0);
  const draftRef = useRef(draft);
  const editRevision = useRef(0);
  const syncedRevision = useRef(0);
  const navigationOrigin = useRef<{ query: string; revision: number } | null>(null);
  const historyNavigation = useRef(false);
  const previousSearch = useRef({ query, creating, joinPolicy });
  const delayed = useRef<ReturnType<typeof setTimeout>>(undefined);
  const search = useRef(onSearch);
  useEffect(() => {
    search.current = onSearch;
  });
  const current = draft.trim() === query;
  const page = more?.query === query && more.source === data ? more.page : data;
  const rows = current ? page.communities : [];
  const nextOffset = current ? page.next_offset : null;
  const listError =
    current && (page.failed || (pageError?.query === query && pageError.source === data));

  useEffect(() => {
    const onHistoryNavigation = () => {
      historyNavigation.current = true;
    };
    window.addEventListener('popstate', onHistoryNavigation);
    return () => window.removeEventListener('popstate', onHistoryNavigation);
  }, []);

  useEffect(() => {
    const previous = previousSearch.current;
    if (
      previous.query !== query ||
      previous.creating !== creating ||
      previous.joinPolicy !== joinPolicy
    ) {
      const origin = navigationOrigin.current;
      if (
        historyNavigation.current ||
        (origin?.query === query && origin.revision === editRevision.current) ||
        (!origin && editRevision.current === syncedRevision.current)
      ) {
        draftRef.current = query;
        setDraft(query);
        syncedRevision.current = editRevision.current;
      }
      // Keep the history target as an origin: a late response from the previous
      // search must not look like an unrelated, authoritative query change.
      if (historyNavigation.current)
        navigationOrigin.current = { query, revision: editRevision.current };
      else if (origin?.query === query) navigationOrigin.current = null;
      historyNavigation.current = false;
      previousSearch.current = { query, creating, joinPolicy };
      requestVersion.current++;
    }
  }, [query, creating, joinPolicy]);

  useEffect(() => {
    if (creating || draft === query) return undefined;
    const revision = editRevision.current;
    const nextQuery = draft.trim();
    delayed.current = setTimeout(() => {
      navigationOrigin.current = { query: nextQuery, revision };
      search.current(nextQuery);
    }, 300);
    return () => clearTimeout(delayed.current);
  }, [draft, query, creating]);

  function edit(value: string) {
    draftRef.current = value;
    editRevision.current++;
    requestVersion.current++;
    setDraft(value);
    setPageError(null);
  }

  /** Call before navigating away from the draft, so the answer is not taken for another search. */
  function keepDraft(): string {
    // The caller navigates with the draft itself: a delayed search must not overrule it.
    clearTimeout(delayed.current);
    const text = draft.trim();
    navigationOrigin.current = { query: text, revision: editRevision.current };
    return text;
  }

  async function loadMore() {
    if (nextOffset === null || loadingMore || listError) return;
    const version = requestVersion.current;
    const source = data;
    const activeQuery = query;
    setLoadingMore(true);
    try {
      const result = await listPublicCommunities({
        data: {
          ...(activeQuery ? { search: activeQuery } : {}),
          ...(joinPolicy ? { join_policy: joinPolicy } : {}),
          offset: nextOffset,
          limit: 20
        }
      });
      if (version !== requestVersion.current || draftRef.current.trim() !== activeQuery) return;
      setMore({
        query: activeQuery,
        source,
        page: {
          communities: [...rows, ...result.communities],
          next_offset: result.next_offset,
          failed: false
        }
      });
      setPageError(null);
    } catch (error) {
      if (isSessionExpired(error)) return onExpired();
      if (version === requestVersion.current && draftRef.current.trim() === activeQuery)
        setPageError({ query: activeQuery, source });
    } finally {
      setLoadingMore(false);
    }
  }

  return {
    draft,
    edit,
    keepDraft,
    current,
    rows,
    nextOffset,
    listError,
    loadingMore,
    loadMore
  };
}
