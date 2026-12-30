import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import type { MatchEventDetail } from './match-contracts';
import type { ResultPlayer, ResultProposal } from './match-result-model';
import { MatchResultAmendmentCard, scoreLine } from './MatchResultAmendmentCard';
import { ResultCorrectionDialog } from './ResultCorrectionDialog';
import { canRequestResultCorrection } from './result-correction-entitlements';
import type { ResultAmendment } from './result-amendment-model';
import { requestResultAmendment } from './result-amendment.functions';
import type { ResultDisputeResolution } from './result-dispute-model';
import { resultCorrectionStyles as c } from './result-correction.styles';
import { useCorrectionCommand } from './use-result-correction-command';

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

const REPAIR_POLL_MS = 10_000;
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
  onRefresh
}: {
  event: MatchEventDetail;
  proposals: ResultProposal[];
  corrections: ResultCorrectionsData;
  onRefresh: () => void | Promise<void>;
}) {
  const { t } = useTranslation();
  // An approved correction is applied by a background processor: poll while one is pending so
  // the official facts flip as soon as the repair commits.
  const applying = amendments.some((item) => item.pending_application);
  useEffect(() => {
    if (!applying) return undefined;
    const timer = setInterval(() => void onRefresh(), REPAIR_POLL_MS);
    return () => clearInterval(timer);
  }, [applying, onRefresh]);
  const names = new Map<string, ResultPlayer>();
  for (const proposal of proposals)
    for (const player of [...proposal.teams.team_a, ...proposal.teams.team_b])
      names.set(player.user_id, player);
  const liveProposals = new Set(
    amendments.filter((item) => LIVE.has(item.lifecycle)).map((item) => item.proposal_id)
  );
  const requestable = proposals.filter(
    (proposal) =>
      proposal.status === 'confirmed' &&
      !liveProposals.has(proposal.proposal_id) &&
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
        <p role="alert" {...stylex.props(c.error)}>
          {t('matches.corrections.unavailable')}
        </p>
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
      {requestable.map((proposal) => (
        <RequestCorrection key={proposal.proposal_id} proposal={proposal} onRefresh={onRefresh} />
      ))}
    </section>
  );
}

export function RequestCorrection({
  proposal,
  onRefresh,
  link = false
}: {
  proposal: ResultProposal;
  onRefresh: () => void | Promise<void>;
  /** Only the ghost button, as under "Done" on the confirmed screen (frame DsXAh). */
  link?: boolean;
}) {
  const { t } = useTranslation();
  const command = useCorrectionCommand(onRefresh);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  const feedback = command.feedback;
  if (!proposal.confirmation) return null;
  const confirmationId = proposal.confirmation.confirmation_id;
  const dialog = open && (
    <ResultCorrectionDialog
      title={t('matches.corrections.request.title')}
      description={t('matches.corrections.request.description', {
        group: proposal.group_number
      })}
      fieldLabel={t('matches.corrections.request.reason')}
      submitLabel={t('matches.corrections.request.submit')}
      notice={t('matches.corrections.request.notice')}
      pending={command.pending}
      feedbackMessage={feedback && feedback.kind !== 'done' ? t(feedback.copy) : null}
      triggerRef={trigger}
      fallbackFocusRef={link ? trigger : card}
      onClose={() => setOpen(false)}
      onSubmit={(reason) =>
        command.run(
          { request: proposal.proposal_id, confirmationId, reason },
          (commandId) =>
            requestResultAmendment({
              data: {
                proposal_id: proposal.proposal_id,
                expected_confirmation_id: confirmationId,
                reason,
                command_id: commandId
              }
            }),
          'matches.corrections.feedback.requested'
        )
      }
    />
  );
  if (link)
    return (
      <>
        {feedback && feedback.kind === 'done' && (
          <output aria-live="polite" {...stylex.props(c.muted)}>
            {t(feedback.copy)}
          </output>
        )}
        <Button variant="ghost" size="md" ref={trigger} onClick={() => setOpen(true)}>
          {t('matches.results.approved.requestCorrection')}
        </Button>
        {dialog}
      </>
    );
  return (
    <article
      ref={card}
      tabIndex={-1}
      aria-label={t('matches.corrections.requestCardLabel', { number: proposal.group_number })}
      {...stylex.props(c.card, c.requestCard)}
    >
      <p {...stylex.props(c.banner)}>{t('matches.corrections.officialLabel')}</p>
      <p {...stylex.props(c.scoreLine)}>
        {t('matches.results.group', { number: proposal.group_number })} · {scoreLine(proposal.sets)}
      </p>
      <p {...stylex.props(c.muted)}>{t('matches.corrections.requestNote')}</p>
      {feedback && feedback.kind === 'done' && (
        <output aria-live="polite" {...stylex.props(c.muted)}>
          {t(feedback.copy)}
        </output>
      )}
      <div {...stylex.props(c.actions)}>
        <Button size="md" xstyle={c.action} ref={trigger} onClick={() => setOpen(true)}>
          {t('matches.corrections.request.open')}
        </Button>
      </div>
      {dialog}
    </article>
  );
}
