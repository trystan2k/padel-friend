import { rootStyles } from '../../root.styles';
import { useOwnRetry } from '../../components/RefreshStatusProvider';
import * as stylex from '@stylexjs/stylex';
import { Link, Outlet, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import type { CommunityAdminScreenProps } from './community-admin.types';
import { styles } from './community-admin.styles';
import { CommunityAdminDispatcher } from './CommunityAdminViews';

type Props = CommunityAdminScreenProps;

export function CommunityAdminShell() {
  return (
    <main {...stylex.props(styles.page)}>
      <Outlet />
    </main>
  );
}

export function CommunityAdminDenied({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const denied = error instanceof Error && error.message === 'NOT_COMMUNITY_ADMIN';
  const missing = error instanceof Error && error.message === 'COMMUNITY_MEMBER_NOT_FOUND';
  useOwnRetry(!denied && !missing);
  const retry = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await router.invalidate();
      reset();
    } catch {
      // Keep the error boundary visible when refresh fails.
    } finally {
      setBusy(false);
    }
  };
  return (
    <section {...stylex.props(styles.page, styles.statePage, rootStyles.belowChips)}>
      <Card role="alert">
        <h1 {...stylex.props(styles.title)}>
          {t(
            denied
              ? 'communityAdmin.accessDeniedTitle'
              : missing
                ? 'communityAdmin.title.member'
                : 'communityAdmin.errorTitle'
          )}
        </h1>
        <p {...stylex.props(styles.copy)}>
          {t(
            denied
              ? 'communityAdmin.accessDenied'
              : missing
                ? 'communityAdmin.empty.member'
                : 'communityAdmin.error.generic'
          )}
        </p>
        <div {...stylex.props(styles.errorActions)}>
          {!denied && !missing && (
            <Button variant="secondary" disabled={busy} onClick={retry} xstyle={styles.errorAction}>
              {t('communityAdmin.retry')}
            </Button>
          )}
          <ButtonLink to="/dashboard" variant="secondary" xstyle={styles.errorAction}>
            {t('communityAdmin.backToDashboard')}
          </ButtonLink>
        </div>
      </Card>
    </section>
  );
}

export function CommunityAdminLoading() {
  const { t } = useTranslation();
  return (
    <section {...stylex.props(styles.page, styles.statePage)}>
      <output {...stylex.props(styles.copy)}>{t('communityAdmin.loading')}</output>
    </section>
  );
}

export function CommunityAdminEntries({
  communities
}: {
  communities: { id: string; name: string }[];
}) {
  const { t } = useTranslation();
  if (!communities.length) return null;
  return (
    <section
      aria-label={t('communityAdmin.yourCommunities')}
      {...stylex.props(styles.adminEntries)}
    >
      <h2 {...stylex.props(styles.sectionTitle)}>{t('communityAdmin.yourCommunities')}</h2>
      <ul {...stylex.props(styles.adminEntryList)}>
        {communities.map((item) => (
          <li key={item.id} {...stylex.props(styles.adminEntry)}>
            <ListRow
              title={item.name}
              render={
                <Link
                  to="/community/$communityId/admin/requests"
                  params={{ communityId: item.id }}
                />
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CommunityAdminScreen(props: Props) {
  return <CommunityAdminDispatcher key={props.community.id} {...props} />;
}
