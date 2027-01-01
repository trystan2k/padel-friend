import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import type { LeagueDetailResult } from './league-contracts';
import { styles } from './league.styles';
import type { LeagueFeedback } from './use-league-commands';

/** The way back: a former participant is no longer in the community of this League. */
export function useLeagueBack({ access_mode, community }: LeagueDetailResult) {
  const { t } = useTranslation();
  return access_mode === 'former_participant'
    ? { to: '/matches/past' as const, label: t('leagues.former.back') }
    : {
        to: '/community/$communityId/leagues' as const,
        params: { communityId: community.id },
        label: t('leagues.back')
      };
}

/** What the last command answered. The live region stays mounted so success is announced. */
export function LeagueCommandFeedback({
  feedback,
  xstyle
}: {
  feedback: LeagueFeedback;
  xstyle?: StyleXStyles;
}) {
  const { t } = useTranslation();
  const success = feedback?.kind === 'success';
  return (
    <>
      <output
        aria-live="polite"
        {...stylex.props(
          success ? [styles.successText, xstyle] : accessibilityStyles.visuallyHidden
        )}
      >
        {success ? t(feedback.key) : null}
      </output>
      {feedback && feedback.kind !== 'success' && (
        <p role="alert" {...stylex.props(styles.errorText, xstyle)}>
          {t(feedback.kind === 'error' ? `leagues.errors.${feedback.code}` : feedback.key)}
        </p>
      )}
    </>
  );
}

export function FormerParticipantNotice({ community }: { community: string }) {
  const { t } = useTranslation();
  return (
    <Notice tone="neutral" data-testid="former-participant-notice">
      {t('leagues.former.notice', { community })}
    </Notice>
  );
}

export function LeagueStatsRow({
  communityId,
  leagueId
}: {
  communityId: string;
  leagueId: string;
}) {
  const { t } = useTranslation();
  return (
    <ListCard>
      <ListRow
        icon="chart-column"
        title={t('leagues.page.statsTitle')}
        meta={t('leagues.page.statsMeta')}
        render={
          <Link
            to="/community/$communityId/statistics"
            params={{ communityId }}
            search={{ leagueId }}
          />
        }
      />
    </ListCard>
  );
}
