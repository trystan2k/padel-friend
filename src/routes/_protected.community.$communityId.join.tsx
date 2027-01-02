import { createFileRoute, redirect } from '@tanstack/react-router';

// The switcher links here. Until the screen of its own exists, the invitation is in Notifications.
export const Route = createFileRoute('/_protected/community/$communityId/join')({
  beforeLoad: () => {
    throw redirect({ to: '/notifications', replace: true });
  }
});
