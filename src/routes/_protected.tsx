import { Outlet, createFileRoute, redirect } from '@tanstack/react-router';
import { optionalReturnPath } from '../features/auth/return-path';
import { useEffect } from 'react';
import { isOffline } from '../lib/connectivity';
import { markRereadFailed } from '../lib/keep-page-on-lost-read';
import {
  answerFor,
  confirmIdentity,
  orFailedRead,
  rememberAnswer
} from '../lib/offline-navigation';
import { useAuthIdentityGuard } from '../lib/use-auth-identity-guard';
import { getOnboardingStatus } from '../features/player/player.functions';
import { AppShell } from '../features/app-shell/AppShell';
import { CommunitySwitchStatus } from '../features/community/CommunitySwitcherSheet';
import { PlaceRequestsPending } from '../features/matches/PlaceRequestsStates';
import { PullToRefresh } from '../features/app-shell/PullToRefresh';
import { usePageReread } from '../lib/use-page-reread';

// Retires every mounted private view the moment the browser identity ends or is replaced.
function ProtectedLayout() {
  const authUserId = Route.useRouteContext({ select: (context) => context.authUserId });
  useAuthIdentityGuard(authUserId);
  usePageReread();
  useEffect(() => (authUserId ? confirmIdentity(authUserId) : undefined), [authUserId]);
  // The shell mounts once here; it hides itself on wizard, overlay and nested screens.
  return (
    <>
      <CommunitySwitchStatus />
      <PlaceRequestsPending>
        <Outlet />
      </PlaceRequestsPending>
      <AppShell />
      <PullToRefresh />
    </>
  );
}

export const Route = createFileRoute('/_protected')({
  beforeLoad: async ({ location, cause }) => {
    const status = await orFailedRead(
      async () => rememberAnswer(await getOnboardingStatus()),
      async (error) => {
        const last = await answerFor(error);
        if (!last) return null;
        // The page stays, so its re-read has to say that it is out of date.
        markRereadFailed({ cause, location });
        if (!isOffline()) console.warn('reread_failed', error);
        return last;
      }
    );
    if (!status.authenticated) {
      throw redirect({
        to: '/login',
        search: optionalReturnPath(location.href),
        headers: { 'Cache-Control': 'private, no-store' }
      });
    }
    if (!status.complete)
      throw redirect({ to: '/onboarding', search: optionalReturnPath(location.href) });
    return { authUserId: status.userId };
  },
  component: ProtectedLayout
});
