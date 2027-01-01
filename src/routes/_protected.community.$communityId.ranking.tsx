import { createFileRoute } from '@tanstack/react-router';
import {
  CommunityPending,
  CommunitySurface,
  CommunitySurfaceError
} from '../features/community/CommunitySurface';
import { loadCommunitySurface, parseRankingSearch } from '../features/community/community-surface';

export const Route = createFileRoute('/_protected/community/$communityId/ranking')({
  validateSearch: parseRankingSearch,
  loader: ({ params }) => loadCommunitySurface(params.communityId, 'ranking'),
  pendingComponent: () => <CommunityPending view="ranking" />,
  errorComponent: CommunitySurfaceError,
  component: () => (
    <CommunitySurface
      data={Route.useLoaderData()}
      view="ranking"
      ranking={Route.useSearch().by ?? 'skill'}
    />
  )
});
