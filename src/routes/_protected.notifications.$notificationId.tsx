import { rootStyles } from '../root.styles';
import { useOwnRetry } from '../components/RefreshStatusProvider';
import { trackReads } from '../lib/read-failures';
import { useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { createFileRoute, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button/Button';
import { TextLink } from '../components/ui/TextLink/TextLink';
import { loadCommunityEntry } from '../features/community/community-entry-view';
import { getMyNotificationCommunity } from '../features/community/community-entry.functions';
import { isCommunityEntryTarget } from '../features/notifications/notification-target';
import { NotificationDetailPage } from '../features/notifications/NotificationDetailPage';
import {
  getMyMatchNotificationContext,
  getMyNotificationTargetV3
} from '../features/notifications/notifications.functions';
import { getMyInboxTimezone } from '../features/notifications/notification-inbox.functions';
import { styles } from '../features/notifications/notifications.styles';

function Pending() {
  const { t } = useTranslation();
  return <p>{t('notifications.loading')}</p>;
}

function Failed({ reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  useOwnRetry();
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
    <main {...stylex.props(styles.page, rootStyles.belowChips)}>
      <section {...stylex.props(styles.panel)}>
        <p role="alert">{t('notifications.error')}</p>
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => void retry()}>
          {t('notifications.retry')}
        </Button>
        <TextLink to="/notifications">{t('notifications.back')}</TextLink>
      </section>
    </main>
  );
}

export const Route = createFileRoute('/_protected/notifications/$notificationId')({
  loader: async ({ params }) => {
    const reads = trackReads();
    const [target, timeZone] = await Promise.all([
      getMyNotificationTargetV3({ data: { notificationId: params.notificationId } }),
      // A secondary read never fails the page; a lost session already fails the target.
      reads.read(getMyInboxTimezone(), null, 'timeZone')
    ]);
    if (isCommunityEntryTarget(target)) {
      const { community_id } = await getMyNotificationCommunity({
        data: { notificationId: params.notificationId }
      });
      const community = await loadCommunityEntry(community_id);
      return reads.done({ ...target, matchContext: null, timeZone, community });
    }
    if (!target.match_event_id || target.result_context)
      return reads.done({ ...target, matchContext: null, timeZone, community: null });
    const matchContext = await getMyMatchNotificationContext({
      data: { notificationId: params.notificationId }
    });
    return reads.done({ ...target, matchContext, timeZone, community: null });
  },
  // A revisit loads again: a cached status could offer an Accept that was already used.
  gcTime: 0,
  pendingComponent: Pending,
  errorComponent: Failed,
  component: () => {
    const { matchContext, timeZone, community, ...target } = Route.useLoaderData();
    const { notificationId } = Route.useParams();
    return (
      <NotificationDetailPage
        notificationId={notificationId}
        target={target}
        matchContext={matchContext}
        timeZone={timeZone}
        community={community}
      />
    );
  }
});
