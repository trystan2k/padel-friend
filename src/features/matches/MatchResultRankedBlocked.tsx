import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import type { ResultPlayer, ResultProposal } from './match-result-model';
import { matchResultReviewStyles as s } from './match-result.styles';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Notice } from '../../components/ui/Notice/Notice';

/**
 * Visible blocked state for a Ranked group that cannot become official. The only resolution is the
 * existing authorized correction (a truthful played time); play that genuinely breaks the Ranked
 * rules is never converted to Unranked after the fact.
 */
export function MatchResultRankedBlocked({
  eventId,
  proposal,
  withoutCorrection = false,
  disabled = false
}: {
  eventId: string;
  proposal: ResultProposal;
  /** The page already offers the correction. */
  withoutCorrection?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const blocked = proposal.ranked_blocked;
  if (!blocked) return null;
  const players: ResultPlayer[] = [...proposal.teams.team_a, ...proposal.teams.team_b];
  const names = blocked.user_ids
    .map(
      (id) =>
        players.find((player) => player.user_id === id)?.display_name ??
        t('matches.results.unknownPlayer')
    )
    .join(', ');
  const headingId = `ranked-blocked-${proposal.proposal_id}`;
  const correctionLink = (
    <ButtonLink
      variant="secondary"
      size="md"
      disabled={disabled}
      to="/matches/$eventId/record"
      params={{ eventId }}
      search={{
        correctionProposalId: proposal.proposal_id,
        groupNumber: proposal.group_number
      }}
    >
      {t('matches.results.correctResult')}
    </ButtonLink>
  );
  const resolution = proposal.can_correct
    ? t('matches.results.rankedBlocked.resolution')
    : t('matches.results.rankedBlocked.organizerOnly');
  const action = proposal.can_correct && !withoutCorrection && correctionLink;

  // Frames o6Tg2 and w5Fki.
  return (
    <Notice
      tone="warning"
      render={<section />}
      aria-labelledby={headingId}
      action={action}
      xstyle={s.rankedBlockedNotice}
    >
      <h2 id={headingId} {...stylex.props(s.rankedBlockedNoticeTitle)}>
        {t('matches.results.rankedBlocked.title')}
      </h2>
      <span>{t(`matches.results.rankedBlocked.reason.${blocked.reason}`, { names })}</span>
      <span>{resolution}</span>
    </Notice>
  );
}
