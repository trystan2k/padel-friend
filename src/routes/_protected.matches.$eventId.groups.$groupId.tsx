import { rootStyles } from '../root.styles';
import { missedRead, trackReads } from '../lib/read-failures';
import * as stylex from '@stylexjs/stylex';
import { createFileRoute, getRouteApi, notFound, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ReportUnavailable } from '../features/matches/ReportUnavailable';
import { findVoidedResult } from '../features/matches/result-rules';
import { VoidedGroupReport } from '../features/matches/VoidedGroupReport';
import { ConfirmedGroupDetail } from '../features/statistics/ConfirmedGroupDetail';
import { getStatisticsGroupDetail } from '../features/statistics/statistics-history.functions';
import { validateStatisticsGroupDetailInput } from '../features/statistics/statistics.validators';
import { StatisticsError, StatisticsLoading } from '../features/statistics/StatisticsStates';
import { statisticsStyles } from '../features/statistics/statistics.styles';
import { createI18n, resolveLocale } from '../i18n/config';

// The match route has already read who the viewer is, the results and the corrections.
const matchRoute = getRouteApi('/_protected/matches/$eventId');

export const Route = createFileRoute('/_protected/matches/$eventId/groups/$groupId')({
  loader: async ({ params, context, parentMatchPromise }) => {
    let data: { eventId: string; groupId: string };
    try {
      data = validateStatisticsGroupDetailInput(params);
    } catch {
      throw notFound();
    }
    const reads = trackReads();
    const result = await reads.read(
      getStatisticsGroupDetail({ data }),
      { status: 'error' as const, code: 'STATISTICS_UNAVAILABLE' as const },
      '*'
    );
    // A voided result has no report on the server, yet its address still says what happened.
    if (result.status === 'error' && result.code === 'STATISTICS_NOT_FOUND') {
      const match = (await parentMatchPromise).loaderData;
      if (match && !findVoidedResult(match, data.groupId)) {
        // Without these reads a voided result cannot be told from a missing one: offer a retry.
        if (
          match.failed ||
          match.proposalsError ||
          match.corrections.amendmentsError ||
          missedRead(match, 'event', 'proposals', 'corrections')
        ) {
          reads.mark(true, '*');
          return reads.done({
            result: { status: 'error' as const, code: 'STATISTICS_UNAVAILABLE' as const },
            locale: context.locale
          });
        }
        // Who sees the match but not its results gets a page with a way back.
        if (!match.event || !match.proposalsForbidden) throw notFound();
      }
      if (!match) throw notFound();
    }
    return reads.done({ result, locale: context.locale });
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: createI18n(resolveLocale(loaderData?.locale)).t('statistics.detail.report.title') }
    ]
  }),
  pendingComponent: StatisticsLoading,
  component: GroupDetailPage
});

function GroupDetailPage() {
  const { result } = Route.useLoaderData();
  const { groupId } = Route.useParams();
  const { t } = useTranslation();
  const router = useRouter();
  const match = matchRoute.useLoaderData();
  const { event, corrections } = match;
  if (result.status === 'ok')
    return (
      <ConfirmedGroupDetail
        detail={result.value}
        match={{ ...corrections, creatorId: event?.creator_id ?? null }}
      />
    );
  const voided =
    result.code === 'STATISTICS_NOT_FOUND' ? findVoidedResult(match, groupId) : undefined;
  if (voided && event)
    return <VoidedGroupReport event={event} proposal={voided} corrections={corrections} />;
  if (result.code === 'STATISTICS_NOT_FOUND' && event)
    return <ReportUnavailable eventId={event.event_id} />;
  return (
    <main {...stylex.props(rootStyles.belowChips)}>
      <div {...stylex.props(statisticsStyles.pageError)}>
        <h1>{t('statistics.detail.report.title')}</h1>
        <StatisticsError code={result.code} onRetry={() => void router.invalidate()} />
      </div>
    </main>
  );
}
