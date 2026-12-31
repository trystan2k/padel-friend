import { trackReads } from '../lib/read-failures';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { ResultRepairDiagnostics } from '../features/result-repairs/ResultRepairDiagnostics';
import { ResultRepairLoadError } from '../features/result-repairs/ResultRepairLoadError';
import { getResultRepairDiagnostics } from '../features/result-repairs/repair.functions';
import { createI18n, resolveLocale } from '../i18n/config';
import { refreshRoute } from '../lib/refresh-route';

export const Route = createFileRoute('/_protected/community/$communityId/repairs')({
  loader: async ({ params, context }) => {
    const reads = trackReads();
    const result = await reads.read(
      getResultRepairDiagnostics({ data: { community_id: params.communityId } }),
      { status: 'error' as const, code: 'unavailable' as const },
      'result'
    );
    return reads.done({ result, locale: context.locale });
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: createI18n(resolveLocale(loaderData?.locale)).t(
          'matches.corrections.diagnostics.title'
        )
      }
    ]
  }),
  component: CommunityRepairsPage
});

function CommunityRepairsPage() {
  const { result } = Route.useLoaderData();
  const { communityId } = Route.useParams();
  const router = useRouter();
  const refresh = () => refreshRoute(router);
  return result.status === 'ok' ? (
    <ResultRepairDiagnostics
      diagnostics={result.value}
      scope={{ kind: 'community', communityId }}
      onRefresh={refresh}
    />
  ) : (
    <ResultRepairLoadError code={result.code} onRetry={() => void refresh()} />
  );
}
