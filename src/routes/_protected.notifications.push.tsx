import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button/Button';
import { TextLink } from '../components/ui/TextLink/TextLink';
import { getMyNotificationPreferences } from '../features/notifications/notifications.functions';
import { PushSetupPage } from '../features/notifications/PushSetupPage';
import { toPreferences } from '../features/notifications/use-preference-saves';

function Pending() {
  const { t } = useTranslation();
  return <p>{t('notificationPreferences.loading')}</p>;
}
function Failed() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <main>
      <p role="alert">{t('notifications.error')}</p>
      <Button variant="secondary" size="sm" onClick={() => void router.invalidate()}>
        {t('notifications.retry')}
      </Button>
      <TextLink to="/notifications/preferences">{t('push.setup.backToSettings')}</TextLink>
    </main>
  );
}
export const Route = createFileRoute('/_protected/notifications/push')({
  loader: () => getMyNotificationPreferences(),
  // Saving here sends every switch, so it must never start from a cached copy.
  gcTime: 0,
  pendingComponent: Pending,
  errorComponent: Failed,
  component: () => <PushSetupPage preferences={toPreferences(Route.useLoaderData())} />
});
