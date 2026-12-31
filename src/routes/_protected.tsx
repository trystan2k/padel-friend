import { Outlet, createFileRoute, redirect } from '@tanstack/react-router';
import { optionalReturnPath } from '../features/auth/return-path';
import { useEffect } from 'react';
import {
  confirmIdentity,
  lastAnswer,
  orWithoutResponse,
  rememberAnswer
} from '../lib/offline-navigation';
import { useAuthIdentityGuard } from '../lib/use-auth-identity-guard';
import { getOnboardingStatus } from '../features/player/player.functions';
import { AppShell } from '../features/app-shell/AppShell';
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
      <Outlet />
      <AppShell />
      <PullToRefresh />
    </>
  );
}

export const Route = createFileRoute('/_protected')({
  beforeLoad: async ({ location }) => {
    const status = await orWithoutResponse(
      async () => rememberAnswer(await getOnboardingStatus()),
      lastAnswer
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
