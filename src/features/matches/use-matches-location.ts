import { useNavigate, useRouterState } from '@tanstack/react-router';
import { parseMatchesSearch, type MatchesSearch } from './matches-search';

/** Where the router is heading: the chips and the switcher react before the list arrives. */
export function useMatchesLocation() {
  const search = useRouterState({ select: (state) => state.location.search });
  const loading = useRouterState({ select: (state) => state.isLoading });
  const navigate = useNavigate();
  return {
    search: parseMatchesSearch(search),
    loading,
    /** `replace` keeps a filter tap out of the history. */
    setSearch: (next: MatchesSearch, replace = false) =>
      void navigate({ to: '.', search: next, replace, resetScroll: false })
  };
}
