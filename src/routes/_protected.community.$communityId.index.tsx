import { createFileRoute } from '@tanstack/react-router';
import {
  CommunityPending,
  CommunitySurface,
  CommunitySurfaceError
} from '../features/community/CommunitySurface';
import { loadCommunitySurface } from '../features/community/community-surface';

export const Route = createFileRoute('/_protected/community/$communityId/')({
  loader: ({ params }) => loadCommunitySurface(params.communityId, 'overview'),
  pendingComponent: () => <CommunityPending view="overview" />,
  errorComponent: CommunitySurfaceError,
  component: () => <CommunitySurface data={Route.useLoaderData()} view="overview" />
});
