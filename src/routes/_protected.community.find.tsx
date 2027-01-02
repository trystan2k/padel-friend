import { createFileRoute, redirect } from '@tanstack/react-router';
import { optionalReturnPath } from '../features/auth/return-path';
import {
  listMyCommunities,
  listPublicCommunities
} from '../features/community/community.functions';
import { readSearchText } from '../features/community/discovery-search';
import { FindCommunityPage } from '../features/community/FindCommunityPage';
import { isSessionExpired } from '../features/community/use-community-discovery';

type Search = { q?: string; join?: 'instant' | 'approval'; view?: 'create' };

export const Route = createFileRoute('/_protected/community/find')({
  // Every key is set, so an unknown value in the address does not get through.
  validateSearch: (search: Record<string, unknown>): Search => ({
    q: readSearchText(search.q),
    join: search.join === 'instant' || search.join === 'approval' ? search.join : undefined,
    view: search.view === 'create' ? 'create' : undefined
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    if (deps.view === 'create')
      return { communities: [], next_offset: null, failed: false, invitations: [] };
    const expired = (error: unknown) => {
      if (isSessionExpired(error))
        throw redirect({ to: '/login', search: optionalReturnPath('/community/find') });
    };
    const [page, invitations] = await Promise.all([
      listPublicCommunities({
        data: {
          ...(deps.q ? { search: deps.q } : {}),
          ...(deps.join
            ? { join_policy: deps.join === 'instant' ? 'instant' : 'admin_approval' }
            : {}),
          limit: 20,
          offset: 0
        }
      }).then(
        (result) => ({ ...result, failed: false }),
        (error: unknown) => {
          expired(error);
          return { communities: [], next_offset: null, failed: true };
        }
      ),
      // Invitations are an extra here: without them the public list still serves.
      listMyCommunities().then(
        (mine) => mine.filter((community) => community.relation === 'invited'),
        (error: unknown) => {
          expired(error);
          return [];
        }
      )
    ]);
    return { ...page, invitations };
  },
  component: FindRoute
});

function FindRoute() {
  return <FindCommunityPage search={Route.useSearch()} data={Route.useLoaderData()} />;
}
