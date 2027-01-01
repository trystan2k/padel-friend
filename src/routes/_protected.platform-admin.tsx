import { Outlet, createFileRoute, useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { LevelReviewLoadError } from '../features/level-reviews/LevelReviewStates';
import { levelReviewErrorCode } from '../features/level-reviews/level-review-errors';
import { getLevelReviewAccess } from '../features/level-reviews/level-review.functions';
import { isOffline } from '../lib/connectivity';
import { markRereadFailed } from '../lib/keep-page-on-lost-read';
import { isReadFailure } from '../lib/read-failures';
import { refreshRoute } from '../lib/refresh-route';

/**
 * Whose platform-admin pages are on screen: only a granted page mounts. Set in an effect, so also
 * after a first load the server rendered, and never on the server.
 */
let grantedTo: string | null = null;

export const Route = createFileRoute('/_protected/platform-admin')({
  beforeLoad: async ({ context, location, cause }) => {
    let access;
    try {
      access = await getLevelReviewAccess();
    } catch (error) {
      // A failed re-read says nothing about the access: the page stays, flagged out of date.
      if (cause !== 'stay' || grantedTo !== context.authUserId || !isReadFailure(error))
        throw error;
      markRereadFailed({ cause, location });
      if (!isOffline()) console.warn('reread_failed', error);
      return;
    }
    if (!access.is_platform_admin) {
      grantedTo = null;
      throw new Error('LEVEL_REVIEW_FORBIDDEN');
    }
  },
  errorComponent: PlatformAdminError,
  component: PlatformAdminLayout
});

function PlatformAdminLayout() {
  const authUserId = Route.useRouteContext({ select: (context) => context.authUserId });
  useEffect(() => {
    grantedTo = authUserId;
    return () => {
      grantedTo = null;
    };
  }, [authUserId]);
  return <Outlet />;
}

function PlatformAdminError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <LevelReviewLoadError
      code={levelReviewErrorCode(error)}
      returnPath="/platform-admin/level-reviews"
      // The tracked read, so that its outcome flags the page's readers fresh or stale.
      onRetry={() => void refreshRoute(router)}
    />
  );
}
