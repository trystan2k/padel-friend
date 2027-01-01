import { createFileRoute } from '@tanstack/react-router';
import { CreateLeaguePage } from '../features/leagues/CreateLeaguePage';
import {
  LeagueLoading,
  LeagueRefused,
  LeagueRouteError
} from '../features/leagues/LeagueRouteStates';
import { todayInZone } from '../features/leagues/league-form';
import { leagueRefusal } from '../features/leagues/league-errors';
import { listLeagues } from '../features/leagues/league.functions';

export const Route = createFileRoute('/_protected/community/$communityId/leagues/create')({
  loader: async ({ params }) => {
    const data = await listLeagues({ data: { community_id: params.communityId } }).catch(
      leagueRefusal
    );
    if ('refused' in data) return data;
    // Resolved once in the loader so server render and hydration agree on the default start date.
    return { data, today: todayInZone(data.community.timezone) };
  },
  pendingComponent: LeagueLoading,
  errorComponent: LeagueRouteError,
  component: () => {
    const loaded = Route.useLoaderData();
    if ('refused' in loaded) return <LeagueRefused code={loaded.refused} />;
    return <CreateLeaguePage data={loaded.data} today={loaded.today} />;
  }
});
