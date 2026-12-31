import { trackReads } from '../lib/read-failures';
import { createFileRoute } from '@tanstack/react-router';
import { isTransportFailure } from '../lib/connectivity';
import { loadMatches } from '../features/matches/load-matches';
import { MatchesPage } from '../features/matches/MatchesPage';
import { parseMatchesSearch } from '../features/matches/matches-search';
import { getResultsToReview } from '../features/matches/result-review-queue.functions';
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
  loader: async ({ deps, context }) => {
    const data = await loadMatches('past', deps);
    // Read after the list, so an unavailable community is already dropped.
    const communityId = data.list.filters.community_id;
    const filters = historyFilters(communityId);
    let lost = false;
    // The list and its chrome are one value here: a failed read of either keeps both.
    const reads = trackReads();
    reads.mark(Boolean(data.readFailures), 'data');
    const missed = (error: unknown) => {
      lost ||= isTransportFailure(error);
      reads.caught(error, 'past');
    };
    const [history, reviews] = await Promise.all([
      getStatisticsHistory({
        data: { ...filters, limit: 20, cursor: null, includePartner: true }
      }).catch((error: unknown) => {
        missed(error);
        return { status: 'error' as const, code: 'STATISTICS_UNAVAILABLE' as const };
      }),
      getResultsToReview({ data: communityId ? { community_id: communityId } : {} }).catch(
        (error: unknown) => {
          missed(error);
          return { status: 'unavailable' as const };
        }
      )
    ]);
    reads.answered(history, 'past');
    reads.mark(reviews.status === 'unavailable', 'past');
    return reads.done({
      data: lost ? { ...data, list: { ...data.list, lost } } : data,
      past: {
        filters,
        history,
        reviews,
        now: new Date().toISOString(),
        playerId: context.authUserId
      }
    });
  },
  component: () => {
    const { data, past } = Route.useLoaderData();
    return <MatchesPage entry="past" data={data} past={past} />;
  }
});
