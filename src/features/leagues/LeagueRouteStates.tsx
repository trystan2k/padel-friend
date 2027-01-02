import { rootStyles } from '../../root.styles';
import { useOwnRetry } from '../../components/RefreshStatusProvider';
import * as stylex from '@stylexjs/stylex';
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { Card } from '../../components/ui/Card/Card';
import type { LeagueRefusal } from './league-errors';
import { styles } from './league.styles';

export function LeagueLoading() {
  const { t } = useTranslation();
  return (
    <main {...stylex.props(styles.page, styles.statePage)}>
      <output {...stylex.props(styles.context)}>{t('leagues.loading')}</output>
    </main>
  );
}

function LeagueProblem({
  title,
  message,
  action
}: {
  title: string;
  message: string;
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <main {...stylex.props(styles.page, styles.statePage, rootStyles.belowChips)}>
      <Card role="alert" xstyle={styles.card}>
        <h1 {...stylex.props(styles.title)}>{title}</h1>
        <p {...stylex.props(styles.text)}>{message}</p>
        <div {...stylex.props(styles.actions)}>
          {action}
          <TextLink to="/dashboard" xstyle={styles.textLink}>
            {t('leagues.backToDashboard')}
          </TextLink>
        </div>
      </Card>
    </main>
  );
}

/** What a refused reader gets on any League page: nothing about the community or the League. */
export function LeagueRefused({ code }: { code: LeagueRefusal['refused'] }) {
  const { t } = useTranslation();
  return <LeagueProblem title={t('leagues.deniedTitle')} message={t(`leagues.errors.${code}`)} />;
}

export function LeagueRouteError({ reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  useOwnRetry(true);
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
    <LeagueProblem
      title={t('leagues.errorTitle')}
      message={t('leagues.errors.LEAGUE_UNAVAILABLE')}
      action={
        <Button variant="secondary" busy={busy} onClick={retry}>
          {t('leagues.retry')}
        </Button>
      }
    />
  );
}
