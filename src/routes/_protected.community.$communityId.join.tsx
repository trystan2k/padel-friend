import * as stylex from '@stylexjs/stylex';
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadError } from '../components/ui/LoadError/LoadError';
import { TopBar } from '../components/ui/TopBar/TopBar';
import { optionalReturnPath } from '../features/auth/return-path';
import { loadCommunityEntry } from '../features/community/community-entry-view';
import { CommunityEntry } from '../features/community/CommunityEntry';
import { styles } from '../features/community/community-entry.styles';
import { isSessionExpired } from '../features/community/use-community-discovery';

/** The bar and the column of the screen, while there is no status to show. */
function Frame({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main data-route-chrome="navigation" {...stylex.props(styles.page)}>
      <TopBar
        titleAs="p"
        title={t('communityEntry.bar')}
        back={{ to: '/dashboard', label: t('notifications.back') }}
      />
      <div {...stylex.props(styles.content)}>{children}</div>
    </main>
  );
}

function Pending() {
  const { t } = useTranslation();
  return (
    <Frame>
      <output>{t('communityEntry.loading')}</output>
    </Frame>
  );
}

function Failed() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Frame>
      <LoadError title={t('communityEntry.loadFailed')} onRetry={() => router.invalidate()} />
    </Frame>
  );
}

export const Route = createFileRoute('/_protected/community/$communityId/join')({
  loader: async ({ params }) => {
    try {
      return await loadCommunityEntry(params.communityId);
    } catch (error) {
      if (isSessionExpired(error))
        throw redirect({
          to: '/login',
          search: optionalReturnPath(`/community/${params.communityId}/join`)
        });
      throw error;
    }
  },
  // A revisit loads again: a cached status could offer an Accept that was already used.
  gcTime: 0,
  pendingComponent: Pending,
  errorComponent: Failed,
  component: JoinRoute
});

function JoinRoute() {
  const view = Route.useLoaderData();
  const { communityId } = Route.useParams();
  return <CommunityEntry key={communityId} initial={view} />;
}
