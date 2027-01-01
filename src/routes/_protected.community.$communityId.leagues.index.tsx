import { createFileRoute } from '@tanstack/react-router';
import {
  LeagueListPage,
  LeaguesTabError,
  LeaguesTabPending
} from '../features/leagues/LeagueListPage';
import { LeagueRefused } from '../features/leagues/LeagueRouteStates';
import { loadLeaguesTab } from '../features/leagues/leagues-tab';

export const Route = createFileRoute('/_protected/community/$communityId/leagues/')({
  loader: ({ params }) => loadLeaguesTab(params.communityId),
  pendingComponent: LeaguesTabPending,
  errorComponent: LeaguesTabError,
  component: () => {
    const data = Route.useLoaderData();
    return 'refused' in data ? (
      <LeagueRefused code={data.refused} />
    ) : (
      <LeagueListPage data={data} />
    );
  }
});
