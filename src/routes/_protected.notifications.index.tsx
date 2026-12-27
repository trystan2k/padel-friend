import { useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { createFileRoute, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button/Button';
import { TextLink } from '../components/ui/TextLink/TextLink';
import { getHome } from '../features/home/home.functions';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { NotificationsSkeleton } from '../features/notifications/NotificationsSkeleton';
import { getMyInboxTimezone } from '../features/notifications/notification-inbox.functions';
import {
  listMyNotificationAttention,
  listMyNotifications
} from '../features/notifications/notifications.functions';
import { styles } from '../features/notifications/notifications.styles';

function Failed({ reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function retry() {
    if (pending) return;
    setPending(true);
    try {
      await router.invalidate();
      reset();
    } catch {
      // Keep the failed loader state visible when invalidation fails.
    } finally {
      setPending(false);
    }
  }
  return (
    <main {...stylex.props(styles.page)}>
      <section {...stylex.props(styles.panel)}>
        <p role="alert">{t('notifications.error')}</p>
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => void retry()}>
          {t('notifications.retry')}
        </Button>
        <TextLink to="/dashboard">{t('communityAdmin.backToDashboard')}</TextLink>
      </section>
    </main>
  );
}

function Pending() {
  return (
    <main {...stylex.props(styles.page)}>
      <NotificationsSkeleton />
    </main>
  );
}

/** A secondary read never fails the page; an expired session still does. */
function optional<T>(read: Promise<T>): Promise<T | null> {
  return read.catch((error: unknown) => {
    if (error instanceof Error && error.message === 'UNAUTHENTICATED') throw error;
    return null;
  });
}

export async function loadNotificationInbox() {
  const [initial, attention, timezone] = await Promise.all([
    listMyNotifications({ data: { category: 'all', limit: 20 } }),
    optional(listMyNotificationAttention({ data: { category: 'all', limit: 20 } })),
    optional(getMyInboxTimezone())
  ]);
  // "Next up" only fills an empty inbox, so only then is Home read.
  const empty = initial.items.length === 0 && attention?.items.length === 0;
  const home = empty ? await optional(getHome({ data: { community_id: null } })) : null;
  const nextMatch = home?.matches.status === 'ok' ? home.matches.value.next : null;
  return { initial, attention, timezone, nextMatch };
}

export const Route = createFileRoute('/_protected/notifications/')({
  loader: () => loadNotificationInbox(),
  pendingComponent: Pending,
  errorComponent: Failed,
  component: () => <NotificationsPage {...Route.useLoaderData()} />
});
