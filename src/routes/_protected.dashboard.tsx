import { trackReads } from '../lib/read-failures';
import type { HomeData } from '../features/home/home-contracts';
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router';
import { getMyPlayerProfile } from '../features/player/player.functions';
import { loadRatingView } from '../features/player/rating-view';
import { LoadingProfile, ProfileError } from '../features/player/ProfileStates';
import { useRouteRefresh } from '../lib/use-route-refresh';
import { getHome } from '../features/home/home.functions';
import { HomeDashboard } from '../features/home/HomeDashboard';
import { levelTrendOf } from '../features/home/home-model';
import { parseHomeSearch } from '../features/home/home.validators';

/** A Home section whose read failed says so itself; the page then shows the error in its place. */
function hasFailedSection(home: HomeData | null) {
  if (!home) return false;
  const { communities, matches, actions, ranking, places, activity } = home;
  return (
    [communities, matches, actions, ranking, places, activity].some(
      (section) => section?.status === 'error'
    ) ||
    (matches?.status === 'ok' &&
      (matches.value.available === null || matches.value.next?.line_up.status === 'unavailable'))
  );
}

export async function loadDashboardData(deps: { community?: string } = {}) {
  const reads = trackReads();
  const [profile, rating, home] = await Promise.all([
    getMyPlayerProfile(),
    loadRatingView(),
    getHome({ data: { community_id: deps.community ?? null } }).catch((error: unknown) => {
      if (error instanceof Error && error.message === 'UNAUTHENTICATED') throw error;
      reads.caught(error, 'home', 'notificationCount');
      return null;
    })
  ]);
  reads.answered(rating, 'rating');
  reads.mark(hasFailedSection(home), 'home', 'notificationCount');
  return reads.done({ profile, rating, home, notificationCount: home?.unread ?? undefined });
}

export const Route = createFileRoute('/_protected/dashboard')({
  validateSearch: parseHomeSearch,
  loaderDeps: ({ search }) => ({ community: search.community }),
  loader: ({ deps }) => loadDashboardData(deps),
  pendingComponent: LoadingProfile,
  errorComponent: ({ error }) => <ProfileError error={error} next="/dashboard" />,
  component: Dashboard
});

function Dashboard() {
  const router = useRouter();
  const navigate = useNavigate();
  const { profile, rating, home } = Route.useLoaderData();
  useRouteRefresh({ scope: `home:${profile.user_id}:${home?.selection.selectedId ?? 'none'}` });
  return (
    <main data-route-chrome="navigation">
      <HomeDashboard
        home={home}
        playerId={profile.user_id}
        displayName={profile.display_name}
        level={(rating.status === 'ok' ? rating.summary.summary : null) ?? profile}
        levelTrend={levelTrendOf(rating)}
        onSelect={(community) => void navigate({ to: '/dashboard', search: { community } })}
        onRetry={() => void router.invalidate()}
      />
    </main>
  );
}
