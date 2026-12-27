import { createFileRoute } from '@tanstack/react-router';
import { loadMatches } from '../features/matches/load-matches';
import { MatchesPage } from '../features/matches/MatchesPage';
import { parseMatchesSearch } from '../features/matches/matches-search';
import { MatchHistory } from '../features/statistics/MatchHistory';
import { getStatisticsHistory } from '../features/statistics/statistics-history.functions';
import type { StatisticsFilters } from '../features/statistics/statistics-contracts';

const historyFilters = (communityId: string | null): StatisticsFilters => ({
  communityId,
  leagueId: null,
  type: 'all',
  from: null,
  through: null
});

export const Route = createFileRoute('/_protected/matches/past')({
  validateSearch: parseMatchesSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    const data = await loadMatches('past', deps);
    // Read after the list, so an unavailable community is already dropped.
    const filters = historyFilters(data.list.filters.community_id);
    const history = await getStatisticsHistory({
      data: { ...filters, limit: 20, cursor: null }
    }).catch(() => ({ status: 'error' as const, code: 'STATISTICS_UNAVAILABLE' as const }));
    return { data, filters, history };
  },
  component: () => {
    const { data, filters, history } = Route.useLoaderData();
    return (
      <MatchesPage
        entry="past"
        data={data}
        history={
          <MatchHistory
            key={filters.communityId}
            filters={filters}
            initial={history.status === 'ok' ? history.value : null}
            initialError={history.status === 'error' ? history.code : null}
          />
        }
      />
    );
  }
});
