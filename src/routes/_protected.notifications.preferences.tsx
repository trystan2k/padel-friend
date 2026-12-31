import * as stylex from '@stylexjs/stylex';
import { rootStyles } from '../root.styles';
import { useOwnRetry } from '../components/RefreshStatusProvider';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button/Button';
import { TextLink } from '../components/ui/TextLink/TextLink';
import { NotificationPreferencesPage } from '../features/notifications/NotificationPreferencesPage';
import { getMyNotificationPreferences } from '../features/notifications/notifications.functions';

function Pending() {
  const { t } = useTranslation();
  return <p>{t('notificationPreferences.loading')}</p>;
}
function Failed() {
  const { t } = useTranslation();
  const router = useRouter();
  useOwnRetry();
  return (
    <main {...stylex.props(rootStyles.belowChips)}>
      <p role="alert">{t('notifications.error')}</p>
      <Button variant="secondary" size="sm" onClick={() => void router.invalidate()}>
        {t('notifications.retry')}
      </Button>
      <TextLink to="/notifications">{t('notificationPreferences.back')}</TextLink>
    </main>
  );
}
export const Route = createFileRoute('/_protected/notifications/preferences')({
  loader: () => getMyNotificationPreferences(),
  // The switches are seeded once, so a cached copy would show values from before the last change.
  // A preloaded match ignores `gcTime`, so hovering the link must not load it either.
  preload: false,
  gcTime: 0,
  pendingComponent: Pending,
  errorComponent: Failed,
  component: () => <NotificationPreferencesPage initial={Route.useLoaderData()} />
});
