import { rootStyles } from '../root.styles';
import { trackReads } from '../lib/read-failures';
import * as stylex from '@stylexjs/stylex';
import { createFileRoute, notFound, useNavigate, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { OpponentStatistics } from '../features/statistics/OpponentStatistics';
import {
  NO_FILTER_OPTIONS,
  readFilterOptions
} from '../features/statistics/statistics-filter-options';
import {
  filterSearch,
  parseFilterSearch,
  parseRelationshipSearch
} from '../features/statistics/statistics-search';
import { getOpponentStatistics } from '../features/statistics/statistics-relationships.functions';
import { validateStatisticsRelationshipInput } from '../features/statistics/statistics.validators';
import { StatisticsError, StatisticsLoading } from '../features/statistics/StatisticsStates';
import { statisticsStyles } from '../features/statistics/statistics.styles';
import { createI18n, resolveLocale } from '../i18n/config';

export const Route = createFileRoute('/_protected/players/$playerId/opponents/$opponentId')({
  // The focal player stays in the path; filters stay in the URL so every link keeps its scope.
  validateSearch: parseRelationshipSearch,
  loaderDeps: ({ search }) => parseFilterSearch(search),
  loader: async ({ params, deps, context }) => {
    // Malformed path ids are a missing page; only invalid filter combinations get a typed in-page error.
    try {
      validateStatisticsRelationshipInput({
        playerId: params.playerId,
        otherId: params.opponentId
      });
    } catch {
      throw notFound();
    }
    let input;
    try {
      input = validateStatisticsRelationshipInput({
        playerId: params.playerId,
        otherId: params.opponentId,
        ...deps
      });
    } catch {
      return {
        result: { status: 'error' as const, code: 'INVALID_STATISTICS_INPUT' as const },
        options: NO_FILTER_OPTIONS,
        locale: context.locale
      };
    }
    const reads = trackReads();
    const [result, options] = await Promise.all([
      reads.read(
        getOpponentStatistics({
          data: { playerId: input.playerId, otherId: input.otherId, ...deps }
        }),
        { status: 'error' as const, code: 'STATISTICS_UNAVAILABLE' as const },
        'result'
      ),
      readFilterOptions(input.filters, reads)
    ]);
    if (result.status === 'error' && result.code === 'STATISTICS_NOT_FOUND') throw notFound();
    return reads.done({ result, options, locale: context.locale });
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: createI18n(resolveLocale(loaderData?.locale)).t('statistics.navigation.opponent')
      }
    ]
  }),
  pendingComponent: StatisticsLoading,
  component: OpponentStatisticsPage
});

function OpponentStatisticsPage() {
  const { result, options } = Route.useLoaderData();
  const params = Route.useParams();
  const { recentOffset = 0 } = Route.useSearch();
  const { t } = useTranslation();
  const router = useRouter();
  const navigate = useNavigate();
  if (result.status === 'ok') {
    return (
      <OpponentStatistics
        recentOffset={recentOffset}
        onRecentOffsetChange={(offset) =>
          void navigate({
            to: '/players/$playerId/opponents/$opponentId',
            params,
            search: { ...filterSearch(result.value.filters), recentOffset: offset }
          })
        }
        opponent={result.value}
        filterControls={{
          options,
          onRetry: () => void router.invalidate(),
          onApply: (next) =>
            void navigate({
              to: '/players/$playerId/opponents/$opponentId',
              params,
              search: filterSearch(next)
            })
        }}
      />
    );
  }
  return (
    <main {...stylex.props(rootStyles.belowChips)}>
      <div {...stylex.props(statisticsStyles.pageError)}>
        <h1>{t('statistics.navigation.opponent')}</h1>
        <StatisticsError code={result.code} onRetry={() => void router.invalidate()} />
      </div>
    </main>
  );
}
