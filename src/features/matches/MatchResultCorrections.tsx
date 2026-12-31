import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Notice } from '../../components/ui/Notice/Notice';
import type { MatchEventDetail } from './match-contracts';
import type { ResultPlayer, ResultProposal } from './match-result-model';
import { MatchResultAmendmentCard } from './MatchResultAmendmentCard';
import { canRequestResultCorrection } from './result-correction-entitlements';
import type { ResultAmendment } from './result-amendment-model';
import type { ResultDisputeResolution } from './result-dispute-model';
import { resultCorrectionStyles as c } from './result-correction.styles';
import { useApplyingPoll } from './use-result-correction-command';
import { useAwaitingRead } from './awaiting-result-read';
import { AwaitingReadNote } from './AwaitingReadNote';

export type ResultCorrectionsData = {
  amendments: ResultAmendment[];
  /** A voided first result keeps the status `disputed`: only its decision tells. */
  resolutions?: ResultDisputeResolution[];
  /** Amendments or decisions could not be read. */
  amendmentsError: boolean;
  // Display gate only: every command is authorized again by the server.
  isAdmin: boolean;
  callerId?: string | null;
};

const LIVE = new Set(['requested', 'proposal_pending', 'disputed', 'approved_pending_repair']);

/**
 * Correction surfaces of a match: request a correction on a confirmed result, and review and
 * resolve the open corrections. The server grants every command; the buttons only reflect what it
 * reported.
 */
export function MatchResultCorrections({
  event,
  proposals,
  corrections: { amendments, amendmentsError, isAdmin, callerId = null },
  onRefresh,
  withoutRequests = false
}: {
  event: MatchEventDetail;
  proposals: ResultProposal[];
  corrections: ResultCorrectionsData;
  onRefresh: () => void | Promise<void>;
  /** With several groups, a correction is asked for on the group's report. */
  withoutRequests?: boolean;
}) {
  const { t } = useTranslation();
  const awaiting = useAwaitingRead(event.event_id, event.as_of);
  useApplyingPoll(
    amendments.some((item) => item.pending_application),
    onRefresh
  );
  const names = new Map<string, ResultPlayer>();
  for (const proposal of proposals)
    for (const player of [...proposal.teams.team_a, ...proposal.teams.team_b])
      names.set(player.user_id, player);
  // Nothing to ask for on a result with an open correction, or on a voided one.
  const closed = new Set(
    amendments
      .filter(
        (item) =>
          LIVE.has(item.lifecycle) ||
          (item.lifecycle === 'applied' && item.resolution?.decision === 'void')
      )
      .map((item) => item.proposal_id)
  );
  const requestable = proposals.filter(
    (proposal) =>
      !withoutRequests &&
      proposal.status === 'confirmed' &&
      !closed.has(proposal.proposal_id) &&
      canRequestResultCorrection(proposal, event.creator_id, callerId, isAdmin)
  );
  if (!amendmentsError && amendments.length === 0 && requestable.length === 0) return null;
  return (
    <section
      aria-labelledby="result-corrections-heading"
      data-result-corrections
      {...stylex.props(c.section)}
    >
      <h2 id="result-corrections-heading" {...stylex.props(c.sectionTitle)}>
        {t('matches.corrections.title')}
      </h2>
      {amendmentsError && (
        <Notice tone="error" role="alert">
          {t('matches.corrections.unavailable')}
        </Notice>
      )}
      {amendments.map((amendment) => (
        <MatchResultAmendmentCard
          key={amendment.amendment_id}
          amendment={amendment}
          event={event}
          names={names}
          isAdmin={isAdmin}
          onRefresh={onRefresh}
        />
      ))}
      {awaiting && requestable.length > 0 && <AwaitingReadNote />}
      {requestable.map((proposal) => (
        <ButtonLink
          key={proposal.proposal_id}
          variant="secondary"
          size="md"
          disabled={awaiting}
          to="/matches/$eventId/results/$proposalId/correction"
          params={{ eventId: event.event_id, proposalId: proposal.proposal_id }}
        >
          {proposals.length > 1
            ? `${t('matches.results.approved.requestCorrection')} · ${t('matches.results.group', {
                number: proposal.group_number
              })}`
            : t('matches.results.approved.requestCorrection')}
        </ButtonLink>
      ))}
    </section>
  );
}
