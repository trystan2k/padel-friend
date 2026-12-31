import * as stylex from '@stylexjs/stylex';
import { Card } from '../../components/ui/Card/Card';
import { Disclosure } from '../../components/ui/Disclosure/Disclosure';
import { Notice } from '../../components/ui/Notice/Notice';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Button } from '../../components/ui/Button/Button';
import { ResultRepairStatus } from '../result-repairs/ResultRepairStatus';
import type { MatchEventDetail } from './match-contracts';
import type { ResultPlayer } from './match-result-model';
import { MatchResultScoreboard } from './MatchResultScoreboard';
import type { ResultAmendment } from './result-amendment-model';
import { correctionActorName } from './result-rules';
import { cancelResultAmendment, resolveResultDispute } from './result-amendment.functions';
import { useAwaitingRead } from './awaiting-result-read';
import { AwaitingReadNote } from './AwaitingReadNote';
import { ResultCorrectionDialog } from './ResultCorrectionDialog';
import { resultCorrectionStyles as c } from './result-correction.styles';
import { useCorrectionCommand } from './use-result-correction-command';

const shortId = (id: string) => id.slice(0, 8);

/**
 * One result correction: the proposed result beside the reason, the review and resolution actions
 * the server grants, the honest application state (approved is not applied), and the audit chain.
 */
export function MatchResultAmendmentCard({
  amendment,
  event,
  names,
  isAdmin,
  onRefresh,
  onCorrectionPage = false,
  resolveControl
}: {
  amendment: ResultAmendment;
  event: MatchEventDetail;
  names: Map<string, ResultPlayer>;
  isAdmin: boolean;
  onRefresh: () => void | Promise<void>;
  /** The card sits on the correction page itself, so it does not link there. */
  onCorrectionPage?: boolean;
  /** The page draws "Resolve result" itself, as its main action, and opens the dialog here. */
  resolveControl?: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    triggerRef: RefObject<HTMLButtonElement | null>;
  };
}) {
  const { t, i18n } = useTranslation();
  const command = useCorrectionCommand(onRefresh, event);
  const awaiting = useAwaitingRead(event.event_id, event.as_of);
  const [ownResolveOpen, setOwnResolveOpen] = useState(false);
  const ownTrigger = useRef<HTMLButtonElement>(null);
  const resolveOpen = resolveControl?.open ?? ownResolveOpen;
  const setResolveOpen = resolveControl?.onOpenChange ?? setOwnResolveOpen;
  const resolveTrigger = resolveControl?.triggerRef ?? ownTrigger;
  // A voided result is not a correction that took effect with a new score.
  const voided = amendment.lifecycle === 'applied' && amendment.resolution?.decision === 'void';
  // The page under the card has the h1, the match page an h2 of its own above the cards.
  const Heading = onCorrectionPage ? 'h2' : 'h3';
  const Subheading = onCorrectionPage ? 'h3' : 'h4';
  const card = useRef<HTMLElement>(null);
  const locale = i18n.language === 'en' ? 'en-GB' : i18n.language;
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: event.timezone
    }).format(new Date(iso));
  const candidate = amendment.candidate;
  const proposer = (id: string, at: string) => {
    const anAdmin = t('matches.results.anAdmin');
    const name = correctionActorName(id, names, event, anAdmin);
    return name === anAdmin
      ? t('matches.corrections.proposedByAdmin', { date: when(at) })
      : t('matches.corrections.proposedBy', {
          name: name ?? t('matches.results.unknownPlayer'),
          date: when(at)
        });
  };
  const player = (id: string): ResultPlayer =>
    names.get(id) ?? { user_id: id, display_name: null, is_provisional: false };
  const pair = ([first, second]: [string, string]): [ResultPlayer, ResultPlayer] => [
    player(first),
    player(second)
  ];
  const tone =
    amendment.lifecycle === 'disputed' || amendment.lifecycle === 'rejected'
      ? 'danger'
      : amendment.lifecycle === 'applied' && !voided
        ? 'positive'
        : amendment.lifecycle === 'canceled' || voided
          ? 'neutral'
          : 'warning';
  const icon =
    tone === 'danger'
      ? 'flag'
      : tone === 'warning'
        ? 'hourglass'
        : tone === 'positive'
          ? 'circle-check'
          : voided
            ? 'circle-slash'
            : null;
  const openOnPage =
    !onCorrectionPage &&
    (amendment.lifecycle === 'requested' ||
      amendment.lifecycle === 'proposal_pending' ||
      amendment.lifecycle === 'disputed' ||
      amendment.lifecycle === 'approved_pending_repair');
  // Frame CBxOY: a disputed card leads to the correction page, which holds the replacement.
  const submitShown =
    amendment.can_submit_candidate && (onCorrectionPage || amendment.lifecycle !== 'disputed');
  const reviewing = amendment.lifecycle === 'proposal_pending' && candidate !== null;
  const feedback = command.feedback;
  const failureCopy = feedback && feedback.kind !== 'done' ? t(feedback.copy) : null;

  return (
    // Frames TSj3J, CBxOY and creKZ: the card holds the request; what follows from it sits below.
    <article
      ref={card}
      tabIndex={-1}
      id={`amendment-${amendment.amendment_id}`}
      aria-label={t('matches.corrections.cardLabel', { number: amendment.group_number })}
      data-amendment-lifecycle={amendment.lifecycle}
      data-pending-application={amendment.pending_application}
      {...stylex.props(c.correction)}
    >
      <Card xstyle={c.card}>
        <div {...stylex.props(c.badges)}>
          <StatusBadge tone={tone} {...(icon && { icon })}>
            {voided
              ? t('matches.results.voided.heading')
              : t(`matches.corrections.lifecycle.${amendment.lifecycle}`)}
          </StatusBadge>
          {amendment.category && (
            <StatusBadge>
              {t(`matches.corrections.page.categories.${amendment.category}`)}
            </StatusBadge>
          )}
        </div>
        <Heading {...stylex.props(c.sectionTitle)}>
          {t('matches.corrections.cardTitle', { number: amendment.group_number })}
        </Heading>
        <p {...stylex.props(c.muted)}>
          {t('matches.corrections.requestedAt', { date: when(amendment.requested_at) })}
        </p>
        <dl {...stylex.props(c.facts)}>
          <dt {...stylex.props(c.factLabel)}>{t('matches.corrections.reason')}</dt>
          <dd {...stylex.props(c.factValue)}>{amendment.reason}</dd>
        </dl>
      </Card>

      {candidate && (
        <section aria-label={t('matches.corrections.proposed')} {...stylex.props(c.proposed)}>
          <Subheading {...stylex.props(c.proposedLabel)}>
            {t('matches.corrections.proposedVersion', { version: candidate.version })}
          </Subheading>
          <MatchResultScoreboard
            proposal={{
              teams: { team_a: pair(candidate.teams.team_a), team_b: pair(candidate.teams.team_b) },
              sets: candidate.sets
            }}
          />
          <p {...stylex.props(c.muted)}>
            {proposer(candidate.submitted_by, candidate.submitted_at)}
          </p>
          {reviewing && (
            <>
              <p {...stylex.props(c.muted)}>
                {t('matches.corrections.autoConfirm', {
                  deadline: when(candidate.review_deadline_at)
                })}
              </p>
              <p {...stylex.props(c.muted)}>
                {t('matches.results.approvalProgress', {
                  received: candidate.received_team_coverage_count,
                  required: candidate.required_team_coverage_count
                })}
              </p>
              <p {...stylex.props(c.muted)}>{t('matches.corrections.rejectBlocks')}</p>
            </>
          )}
        </section>
      )}

      {amendment.pending_application && (
        <Notice tone="warning" render={<output />}>
          {t('matches.corrections.pendingApplication')}
        </Notice>
      )}
      {amendment.repair && (
        <ResultRepairStatus
          job={amendment.repair}
          canRetry={isAdmin}
          onChanged={onRefresh}
          timezone={event.timezone}
        />
      )}

      {amendment.resolution && (
        <p {...stylex.props(c.muted)}>
          {t('matches.corrections.resolvedBy', {
            decision: t(`matches.corrections.decisions.${amendment.resolution.decision}`),
            justification: amendment.resolution.justification
          })}
        </p>
      )}
      {amendment.decision?.source === 'ADMIN_OVERRIDE' &&
        amendment.resolution?.decision !== 'void' && (
          <p {...stylex.props(c.muted)}>{t('matches.corrections.adminOverride')}</p>
        )}

      {feedback && (
        <output
          aria-live="polite"
          aria-atomic="true"
          {...stylex.props(feedback.kind === 'done' ? c.muted : c.error)}
        >
          {t(feedback.copy)}
        </output>
      )}

      {awaiting && !onCorrectionPage && <AwaitingReadNote />}

      <div {...stylex.props(c.actions)}>
        {openOnPage && (
          <ButtonLink
            size="md"
            variant={amendment.can_approve || amendment.can_reject ? 'primary' : 'secondary'}
            to="/matches/$eventId/results/$proposalId/correction"
            params={{ eventId: event.event_id, proposalId: amendment.proposal_id }}
          >
            {t(
              amendment.can_approve || amendment.can_reject
                ? 'matches.corrections.page.checkLink'
                : 'matches.corrections.page.open'
            )}
          </ButtonLink>
        )}
        {submitShown && (
          <ButtonLink
            // Frame TSj3J: replacing a score is the secondary action; the first one leads.
            variant={candidate ? 'secondary' : 'primary'}
            size="md"
            disabled={awaiting}
            to="/matches/$eventId/record"
            params={{ eventId: event.event_id }}
            search={{
              correctionProposalId: amendment.proposal_id,
              groupNumber: amendment.group_number,
              amendmentId: amendment.amendment_id
            }}
          >
            {t(candidate ? 'matches.corrections.resubmit' : 'matches.corrections.submitCandidate')}
          </ButtonLink>
        )}
        {amendment.can_resolve && candidate && !resolveControl && (
          <Button
            variant="secondary"
            size="md"
            ref={resolveTrigger}
            busy={command.pending || awaiting}
            focusableWhenDisabled
            onClick={() => setResolveOpen(true)}
          >
            {t('matches.corrections.resolve.open')}
          </Button>
        )}
        {amendment.can_cancel && (
          <Button
            variant="secondary"
            size="md"
            busy={command.pending || awaiting}
            focusableWhenDisabled
            onClick={() =>
              void command.run(
                { cancel: amendment.amendment_id },
                (commandId) =>
                  cancelResultAmendment({
                    data: { amendment_id: amendment.amendment_id, command_id: commandId }
                  }),
                'matches.corrections.feedback.canceled'
              )
            }
          >
            {t('matches.corrections.cancel')}
          </Button>
        )}
      </div>

      <Disclosure title={t('matches.corrections.history')}>
        <ol {...stylex.props(c.list)}>
          <li>
            {t('matches.corrections.historyRequested', { date: when(amendment.requested_at) })}
          </li>
          {candidate && (
            <li>
              {t('matches.corrections.historyCandidate', {
                version: candidate.version,
                date: when(candidate.submitted_at)
              })}
            </li>
          )}
          {candidate && (
            <li>
              {t('matches.corrections.historyReviews', {
                teamA: candidate.team_a_approval_count,
                teamB: candidate.team_b_approval_count,
                received: candidate.received_team_coverage_count,
                required: candidate.required_team_coverage_count
              })}
            </li>
          )}
          {amendment.decision && (
            <li>
              {t('matches.corrections.historyDecision', {
                source: t(`matches.corrections.sources.${amendment.decision.source}`),
                date: when(amendment.decision.decided_at)
              })}
            </li>
          )}
          {amendment.resolution && (
            <li>
              {t('matches.corrections.historyResolution', {
                decision: t(`matches.corrections.decisions.${amendment.resolution.decision}`),
                date: when(amendment.resolution.decided_at)
              })}
            </li>
          )}
          {amendment.repair && (
            <li>
              {t('matches.corrections.historyRepair', {
                status: t(`matches.corrections.repair.status.${amendment.repair.status}`),
                attempts: amendment.repair.attempt_count
              })}
              {amendment.repair.committed_revision !== null &&
                ` · ${t('matches.corrections.repair.revision')} ${amendment.repair.committed_revision}`}
            </li>
          )}
          <li>
            {amendment.official_confirmation_id &&
            amendment.official_confirmation_id !== amendment.base_confirmation_id
              ? t('matches.corrections.historyRevisionApplied', {
                  base: shortId(amendment.base_confirmation_id),
                  version: amendment.base_version,
                  current: shortId(amendment.official_confirmation_id)
                })
              : t('matches.corrections.historyRevisionPending', {
                  base: shortId(amendment.base_confirmation_id),
                  version: amendment.base_version
                })}
          </li>
          <li>
            {t('matches.corrections.historyReference', {
              amendment: shortId(amendment.amendment_id),
              job: amendment.repair_job_id ? shortId(amendment.repair_job_id) : '—'
            })}
          </li>
        </ol>
      </Disclosure>

      {resolveOpen && candidate && (
        <ResultCorrectionDialog
          title={t('matches.corrections.resolve.title')}
          description={t('matches.corrections.resolve.description', {
            group: amendment.group_number
          })}
          decisionLegend={t('matches.corrections.resolve.legend')}
          decisions={(['uphold', 'replace', 'void'] as const).map((value) => ({
            value,
            label: t(`matches.corrections.resolve.options.${value}`),
            hint: t(`matches.corrections.resolve.hints.${value}`)
          }))}
          fieldLabel={t('matches.corrections.resolve.justification')}
          submitLabel={t('matches.corrections.resolve.submit')}
          notice={t('matches.corrections.resolve.notice')}
          pending={command.pending}
          feedbackMessage={failureCopy}
          triggerRef={resolveTrigger}
          fallbackFocusRef={card}
          onClose={() => setResolveOpen(false)}
          onSubmit={(justification, decision) =>
            command.run(
              {
                resolve: amendment.proposal_id,
                version: candidate.version,
                decision,
                justification
              },
              (commandId) =>
                resolveResultDispute({
                  data: {
                    proposal_id: amendment.proposal_id,
                    expected_base_confirmation_id: amendment.base_confirmation_id,
                    expected_candidate_version: candidate.version,
                    decision,
                    justification,
                    command_id: commandId
                  }
                }),
              'matches.corrections.feedback.resolved'
            )
          }
        />
      )}
    </article>
  );
}
