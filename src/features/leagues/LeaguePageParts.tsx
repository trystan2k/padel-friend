import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Card } from '../../components/ui/Card/Card';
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
      {feedback?.kind === 'error' && (
        <p role="alert" {...stylex.props(styles.errorText, xstyle)}>
          {t(`leagues.errors.${feedback.code}`)}
        </p>
      )}
    </>
  );
}

export function FormerParticipantNotice() {
  const { t } = useTranslation();
  return (
    <Card xstyle={styles.formerNotice} data-testid="former-participant-notice">
      <span {...stylex.props(styles.formerGlyph)}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          data-testid="former-participant-icon"
          {...stylex.props(styles.formerIcon)}
        >
          <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </span>
      <div {...stylex.props(styles.formerCopy)}>
        <h2 {...stylex.props(styles.formerTitle)}>{t('leagues.former.title')}</h2>
        <p {...stylex.props(styles.muted)}>{t('leagues.former.body')}</p>
      </div>
    </Card>
  );
}
