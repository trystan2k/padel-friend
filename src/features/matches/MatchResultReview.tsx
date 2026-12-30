import * as stylex from '@stylexjs/stylex';
import { Card } from '../../components/ui/Card/Card';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { MatchEventDetail } from './match-contracts';
import type { ResultCorrectionsData } from './MatchResultCorrections';
import { DisputeFacts, MatchResultHalted, VoidedFacts } from './MatchResultDispute';
import { MatchResultOutcome } from './MatchResultOutcome';
import { MatchResultSent } from './MatchResultSent';
import { MatchResultRankedBlocked } from './MatchResultRankedBlocked';
import { MatchResultRejectDialog } from './MatchResultRejectDialog';
import { MatchResultScoreboard } from './MatchResultScoreboard';
import { MatchResultTeams } from './MatchResultFacts';
import type { ResultProposal, ResultRejectionReason } from './match-result-model';
import { resultScreenStyles as screenStyles } from './match-result-screen.styles';
import { canRequestResultCorrection } from './result-correction-entitlements';
import {
  disputeReasonKey,
  formatResultMoment,
  pendingStakes,
  resultMeaning,
  resultOutcome,
  resultPhase,
  resultView,
  shortName,
  reviewClock,
  scoreText,
  viewerSide,
  whoCanAnswer
} from './result-rules';
import { ResultMeaning } from './ResultMeaning';
import { useResultClock } from './use-result-clock';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import { matchResultReviewStyles as s, matchResultStyles as base } from './match-result.styles';
import { useMatchResultReview } from './use-match-result-review';

/** What the single-result detail knows and the card does not: it then shows the screens. */
export type ResultScreen = {
  event: MatchEventDetail;
  isAdmin: boolean;
  /** The match overview, closed under the screen. */
  details: ReactNode;
  /** The normal match page around the card, for every state without a screen of its own. */
  page: (card: ReactNode) => ReactNode;
};

export function MatchResultReview({
  eventId,
  proposal,
  timezone,
  asOf,
  compact = false,
  recording = false,
  actionSlot,
  screen,
  callerId = null,
  disputes,
  onRefresh
}: {
  eventId: string;
  proposal: ResultProposal;
  timezone: string;
  asOf: string;
  compact?: boolean;
  recording?: boolean;
  /**
   * With several groups, the detail's sticky bar takes the actions of the one that waits for the
   * viewer (null until the slot mounts); omitted, they stay in the card.
   */
  actionSlot?: HTMLElement | null;
  screen?: ResultScreen;
  /** The viewer, for the helper and the screens. */
  callerId?: string | null;
  /** The admin decisions of the match, and whether the viewer settles this dispute. */
  disputes?: Pick<ResultCorrectionsData, 'resolutions' | 'isAdmin' | 'amendmentsError'>;
  onRefresh: () => void | Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const [rejectOpen, setRejectOpen] = useState(false);
  const rejectTrigger = useRef<HTMLButtonElement>(null);
  const resultCard = useRef<HTMLElement>(null);
  const haltedHeading = useRef<HTMLHeadingElement>(null);
  const review = useMatchResultReview({ proposal, onRefresh });
  // "Done" leaves the screen for the normal match page.
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done) resultCard.current?.focus();
  }, [done]);
  const justDisputed =
    review.feedback?.kind === 'recorded' &&
    review.feedback.decision === 'reject' &&
    review.feedback.version === proposal.version;
  // Once the sheet is gone, the heading of the screen that explains the dispute takes focus.
  useEffect(() => {
    if (justDisputed && !rejectOpen) haltedHeading.current?.focus();
  }, [justDisputed, rejectOpen]);
  const now = useResultClock(asOf, {
    subject: `${proposal.proposal_id}:${proposal.version}`,
    ticking: proposal.status === 'pending'
  });
  const resolutions = disputes?.resolutions ?? [];
  const voided = resultPhase(proposal, { now, resolutions }) === 'voided';
  const resolution = voided
    ? resolutions.find(
        (item) =>
          item.proposal_id === proposal.proposal_id && item.candidate_version === proposal.version
      )
    : undefined;
  // Without the decisions a voided result looks disputed: offer nothing then.
  const canSettle =
    proposal.status === 'disputed' &&
    !voided &&
    disputes?.isAdmin === true &&
    !disputes.amendmentsError;
  // `lg` leads the sticky bar (frame xoPOj); `md` sits in the card.
  const settleLink = (size: 'lg' | 'md') =>
    canSettle && (
      <ButtonLink
        size={size}
        to="/matches/$eventId/results/$proposalId/dispute"
        params={{ eventId, proposalId: proposal.proposal_id }}
      >
        {t('matches.results.settle.link')}
      </ButtonLink>
    );
  const locale = i18n.language === 'en' ? 'en-GB' : i18n.language;
  const fullDate = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone
  });
  const pending = proposal.status === 'pending';
  const resultDeadline = fullDate.format(new Date(proposal.review_deadline_at));
  const submittedAt = fullDate.format(new Date(proposal.submitted_at));
  const submitterName = proposal.submitted_by_name ?? t('matches.results.unknownPlayer');
  const stale = review.feedback?.kind === 'stale' ? review.feedback : null;
  const canReviewCurrent = stale !== null && proposal.version >= stale.version;
  const currentFeedback = review.feedback;
  const feedbackCopy = (() => {
    const feedback = currentFeedback;
    if (!feedback) return null;
    if (feedback.kind === 'recorded') {
      if (feedback.decision === 'approve' && feedback.status === 'confirmed')
        return t('matches.results.review.recorded.approveConfirmed');
      if (feedback.decision === 'approve') return t('matches.results.review.recorded.approve');
      return t('matches.results.review.recorded.reject');
    }
    if (feedback.kind === 'offline') return t('matches.results.review.offline');
    if (feedback.kind === 'error') return t(feedback.copy);
    if (feedback.kind === 'stale')
      return t('matches.results.conflicts.currentProposal', {
        version: feedback.version,
        status: t(`matches.results.lifecycleStatus.${feedback.status}`)
      });
    return t(feedback.copy);
  })();

  const outcome = resultOutcome(proposal.teams, proposal.sets, null);
  const statusLabel = voided
    ? t('matches.results.pill.voided')
    : proposal.status === 'pending'
      ? proposal.version > 1
        ? t('matches.results.lifecycleStatus.correctionPending')
        : t('matches.results.pending')
      : proposal.status === 'disputed'
        ? t('matches.results.lifecycleStatus.disputed')
        : t(
            proposal.confirmation?.source === 'AUTO_48H'
              ? 'matches.results.confirmation.auto'
              : proposal.confirmation?.source === 'ADMIN_OVERRIDE'
                ? 'matches.corrections.adminOverride'
                : 'matches.results.confirmation.manual'
          );

  // Row sizing only inside the card: in the column sticky bar a flex basis would become height.
  const actionStyle = actionSlot === undefined ? s.action : undefined;

  const showApprove =
    proposal.can_approve &&
    !(
      review.feedback?.kind === 'recorded' &&
      review.feedback.decision === 'approve' &&
      review.feedback.version === proposal.version
    );
  const showReject =
    proposal.can_reject &&
    !(
      review.feedback?.kind === 'recorded' &&
      review.feedback.decision === 'reject' &&
      review.feedback.version === proposal.version
    );

  const history = (proposal.version_timeline.length > 1 || proposal.status === 'disputed') && (
    <details>
      <summary {...stylex.props(base.summary)}>{t('matches.results.timelineTitle')}</summary>
      <ol {...stylex.props(base.recap)}>
        {proposal.version_timeline.map((entry) => (
          <li key={`${entry.version}-${entry.submitted_at}`}>
            <p {...stylex.props(s.resultMeta)}>
              <span>
                {t('matches.results.versionLabel', { version: entry.version })} ·{' '}
                {t(`matches.results.lifecycleStatus.${entry.status}`)}
              </span>
              <span>
                {t('matches.results.submittedByAt', {
                  name: entry.submitted_by_name ?? t('matches.results.unknownPlayer'),
                  submittedAt: fullDate.format(new Date(entry.submitted_at))
                })}
              </span>
            </p>
            {entry.decisions.map((decision) => (
              <p
                key={`${decision.reviewer_id}-${decision.decided_at}`}
                {...stylex.props(s.impactCopy)}
              >
                {decision.decision === 'reject' && decision.reason_code
                  ? t('matches.results.disputedBy', {
                      name: decision.reviewer_name ?? t('matches.results.unknownPlayer'),
                      reason: t(
                        `matches.results.reject.reasons.${disputeReasonKey(decision.reason_code)}`
                      )
                    })
                  : t('matches.results.review.decisionRecorded', {
                      decision: t(`matches.results.review.decisions.${decision.decision}`),
                      name: decision.reviewer_name ?? t('matches.results.unknownPlayer')
                    })}
              </p>
            ))}
          </li>
        ))}
      </ol>
    </details>
  );

  // A disputed or voided result: why, what happens now, and what the viewer may do about it.
  const halted = proposal.status === 'disputed' && (
    <div {...stylex.props(s.compactLifecycle)}>
      {voided ? (
        <VoidedFacts
          aria-label={t('matches.results.meaning.title')}
          event={{
            competition_status: screen?.event.competition_status ?? null,
            league_name: screen?.event.league_name ?? null,
            timezone
          }}
          resolution={resolution}
        />
      ) : (
        <DisputeFacts
          aria-label={t('matches.results.dispute.next')}
          proposal={proposal}
          callerId={callerId}
          timezone={timezone}
        />
      )}
      {settleLink('md')}
      {proposal.can_correct && !canSettle && (
        <ButtonLink
          variant="secondary"
          size="md"
          xstyle={s.correctionAction}
          to="/matches/$eventId/record"
          params={{ eventId }}
          search={{
            correctionProposalId: proposal.proposal_id,
            groupNumber: proposal.group_number
          }}
        >
          {t('matches.results.correctResult')}
        </ButtonLink>
      )}
    </div>
  );

  const answer = whoCanAnswer(proposal, callerId);
  const answerHelper =
    answer &&
    (answer.code === 'pair'
      ? t('matches.results.answer.youOrPartner', {
          partner: answer.partner ?? t('matches.results.unknownPlayer')
        })
      : t(`matches.results.answer.${answer.code === 'each_pair' ? 'eachPair' : 'yours'}`));

  async function submitReject(reasonCode: ResultRejectionReason, reasonNote: string | null) {
    return review.reject(reasonCode, reasonNote);
  }

  const dialog = rejectOpen && (
    <MatchResultRejectDialog
      score={scoreText(proposal.sets, viewerSide(proposal.teams, callerId))}
      submitterName={shortName(proposal.submitted_by_name) ?? t('matches.results.unknownPlayer')}
      stakes={pendingStakes(
        screen?.event ?? { event_type: 'competitive', competition_status: null },
        proposal.sets
      )}
      triggerRef={rejectTrigger}
      fallbackFocusRef={screen && justDisputed ? haltedHeading : resultCard}
      pending={review.pending}
      feedbackMessage={
        review.feedback?.kind === 'error'
          ? t(review.feedback.copy)
          : review.feedback?.kind === 'offline'
            ? t('matches.results.review.offline')
            : review.feedback?.kind === 'stale'
              ? t('matches.results.conflicts.currentProposal', {
                  version: review.feedback.version,
                  status: t(`matches.results.lifecycleStatus.${review.feedback.status}`)
                })
              : review.feedback?.kind === 'deadline'
                ? t(review.feedback.copy)
                : null
      }
      onClose={() => setRejectOpen(false)}
      onSubmit={submitReject}
    />
  );

  const card = (
    <Card
      render={<article />}
      ref={resultCard}
      aria-label={t('matches.results.group', { number: proposal.group_number })}
      tabIndex={-1}
      data-result-status={proposal.status}
      xstyle={[s.resultCard, compact && s.compactResultCard]}
    >
      {compact || pending ? (
        <CompactResultSummary
          proposal={proposal}
          statusLabel={statusLabel}
          timezone={timezone}
          asOf={asOf}
          halted={halted}
        />
      ) : (
        <>
          <header {...stylex.props(s.resultHeader)}>
            <h3 {...stylex.props(s.groupHeading)}>
              {t('matches.results.group', { number: proposal.group_number })}
            </h3>
            <span
              {...stylex.props(
                s.statusBadge,
                proposal.status === 'disputed' ? s.statusDisputed : s.statusConfirmed,
                voided && s.statusAwaiting
              )}
            >
              {statusLabel}
            </span>
          </header>
          <p {...stylex.props(s.resultMeta)}>
            <span>
              {t('matches.results.versionLabel', { version: proposal.version })} ·{' '}
              {t('matches.results.submittedByAt', {
                name: submitterName,
                submittedAt
              })}
            </span>
            <span>{t('matches.results.reviewDeadline', { deadline: resultDeadline })}</span>
          </p>
          <div {...stylex.props(s.facts)}>
            <MatchResultTeams teams={proposal.teams} />
            <section aria-label={t('matches.results.setScores')}>
              <MatchResultScoreboard proposal={proposal} phase={voided ? 'voided' : undefined} />
              {!voided && (
                <p {...stylex.props(s.impactCopy)}>
                  {t(`matches.results.outcome.${proposal.classification}`, {
                    ...(outcome.code === 'win' && {
                      winnerSets: outcome.winnerSets,
                      loserSets: outcome.loserSets
                    })
                  })}
                </p>
              )}
            </section>
          </div>
          {proposal.status === 'disputed' ? (
            halted
          ) : (
            <>
              <p {...stylex.props(s.impactCopy)}>
                {t('matches.results.confirmedAt', {
                  confirmedAt: fullDate.format(new Date(proposal.confirmation!.confirmed_at))
                })}
              </p>
              {!proposal.rating_effective && (
                <p {...stylex.props(s.impactCopy)}>{t('matches.results.ratingEffectNone')}</p>
              )}
            </>
          )}
        </>
      )}

      {history}

      {stale && (
        <section {...stylex.props(s.inlineFeedback)}>
          <output aria-live="polite" aria-atomic="true">
            {feedbackCopy}
          </output>
          {canReviewCurrent ? (
            <Button variant="secondary" size="sm" onClick={() => review.clearFeedback()}>
              {t('matches.results.review.reviewCurrent')}
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => void onRefresh()}>
              {t('matches.results.reload')}
            </Button>
          )}
        </section>
      )}
      {proposal.status !== 'confirmed' && !voided && (
        <MatchResultRankedBlocked
          eventId={eventId}
          proposal={proposal}
          recording={recording}
          // A disputed card has its own correction link, or the admin's "Settle dispute".
          withoutCorrection={proposal.status === 'disputed'}
        />
      )}
      {feedbackCopy && !rejectOpen && review.feedback?.kind !== 'stale' && (
        <output
          aria-live="polite"
          aria-atomic="true"
          {...stylex.props(
            s.inlineFeedback,
            review.feedback?.kind === 'recorded' ? s.feedbackSuccess : s.feedbackError
          )}
        >
          {feedbackCopy}
        </output>
      )}
      {review.feedback?.kind === 'error' && review.feedback.retryable && review.online && (
        <Button
          variant="secondary"
          size="sm"
          disabled={review.pending}
          onClick={() => void review.retry()}
        >
          {t('matches.results.review.retry')}
        </Button>
      )}
      {pending &&
        !stale &&
        !(
          review.feedback?.kind === 'recorded' &&
          review.feedback.version === proposal.version &&
          review.feedback.status !== 'pending'
        ) &&
        (review.online ? (
          <ReviewActionHost
            slot={actionSlot}
            empty={!showApprove && !showReject}
            helper={
              answerHelper &&
              `${t('matches.results.group', { number: proposal.group_number })} · ${answerHelper}`
            }
          >
            {showApprove && (
              <Button
                xstyle={actionStyle}
                disabled={review.pending}
                onClick={() => void review.approve()}
              >
                {t(
                  review.pending
                    ? 'matches.results.review.approving'
                    : 'matches.results.check.approve'
                )}
              </Button>
            )}
            {showReject && (
              <Button
                variant="secondary"
                xstyle={actionStyle}
                ref={rejectTrigger}
                disabled={review.pending}
                onClick={() => setRejectOpen(true)}
              >
                {t('matches.results.check.wrong')}
              </Button>
            )}
          </ReviewActionHost>
        ) : review.feedback?.kind !== 'offline' ? (
          <output aria-live="polite" {...stylex.props(s.inlineFeedback, s.feedbackError)}>
            {t('matches.results.review.offline')}
          </output>
        ) : null)}
      {!screen && dialog}
    </Card>
  );

  if (!screen) return card;
  // Outside the screen and the page, so a refresh that swaps them keeps the open dialog.
  return (
    <>
      {renderScreen(screen)}
      {dialog}
    </>
  );

  function renderScreen({ event, isAdmin, details, page }: ResultScreen) {
    const recorded =
      review.feedback?.kind === 'recorded' &&
      review.feedback.decision === 'approve' &&
      review.feedback.version === proposal.version
        ? review.feedback
        : null;
    // The viewer's own yes, while the server's state still agrees with the answer it gave.
    const justApproved =
      recorded?.status === 'confirmed' || (recorded?.status === 'pending' && pending);
    const disputed = proposal.status === 'disputed' || justDisputed;
    if (done || (!pending && !justApproved && !disputed)) return page(card);

    const confirmed = justApproved && recorded?.status === 'confirmed';
    const phase = resultPhase(proposal, { now, resolutions });
    const waiting = phase === 'ranked_blocked' ? phase : phase === 'confirming' ? phase : 'pending';
    const view = resultView(proposal, callerId);
    const outcomeShown = justApproved || (view === 'answered' && waiting !== 'confirming');
    const asking =
      !disputed &&
      !outcomeShown &&
      waiting !== 'confirming' &&
      (view === 'check' || view === 'dispute_only');
    const scoreChanged = stale !== null;
    // After a change, the buttons come back only with the new score on screen.
    const actionable = asking && review.online && (!scoreChanged || canReviewCurrent);
    const approveShown = actionable && showApprove;
    const rejectShown = actionable && showReject;
    const moment = (instant: string, options?: { dateOnly: boolean }) =>
      formatResultMoment(instant, i18n.language, timezone, options);
    const sent = !disputed && !outcomeShown && !asking;
    const scoreboard = (
      <MatchResultScoreboard
        proposal={proposal}
        callerId={callerId}
        title={event.venue_name}
        place={[
          moment(proposal.played_at_utc, sent ? undefined : { dateOnly: true }),
          t('matches.results.group', { number: proposal.group_number }),
          !sent && event.competition_status === 'ranked' && t('matches.competition.ranked')
        ]
          .filter(Boolean)
          .join(' · ')}
        phase={voided ? 'voided' : disputed ? 'disputed' : confirmed ? 'confirmed' : waiting}
      />
    );
    const notices = (
      <>
        {!confirmed && !voided && (
          <MatchResultRankedBlocked
            eventId={eventId}
            proposal={proposal}
            page
            withoutCorrection={disputed}
          />
        )}
        {disputed && disputes?.amendmentsError && (
          // Without the decisions a voided result cannot be told from a disputed one.
          <Notice tone="error" role="alert">
            {t('matches.corrections.unavailable')}
          </Notice>
        )}
        {scoreChanged && !confirmed && !disputed && (
          <Notice
            tone="warning"
            render={<output />}
            action={
              !canReviewCurrent && (
                <Button variant="secondary" size="sm" onClick={() => void onRefresh()}>
                  {t('matches.results.reload')}
                </Button>
              )
            }
          >
            {t('matches.results.check.scoreChanged')}
          </Notice>
        )}
      </>
    );
    const requestable =
      confirmed &&
      proposal.status === 'confirmed' &&
      canRequestResultCorrection(proposal, event.creator_id, callerId, isAdmin);
    const failure = review.feedback?.kind === 'error' ? review.feedback : null;
    const message =
      !review.online || review.feedback?.kind === 'offline'
        ? asking && t('matches.results.review.offline')
        : review.feedback?.kind === 'error' || review.feedback?.kind === 'deadline'
          ? !rejectOpen && feedbackCopy
          : false;
    return (
      <main
        data-result-route="lifecycle"
        data-route-chrome="navigation"
        {...stylex.props(screenStyles.page)}
      >
        <TopBar
          titleAs="p"
          title={t(
            sent || (disputed && !justDisputed)
              ? 'matches.detail.barTitle'
              : 'matches.results.check.title'
          )}
          back={{ to: '/matches', label: t('matches.back') }}
        />
        <article
          ref={resultCard}
          id={`result-group-${proposal.group_number}`}
          tabIndex={-1}
          aria-label={t('matches.results.group', { number: proposal.group_number })}
          data-result-status={confirmed ? 'confirmed' : disputed ? 'disputed' : proposal.status}
          {...stylex.props(screenStyles.content)}
        >
          {disputed ? (
            <MatchResultHalted
              headingRef={haltedHeading}
              title={t(
                voided
                  ? 'matches.results.voided.heading'
                  : justDisputed
                    ? 'matches.results.dispute.sentHeading'
                    : 'matches.results.dispute.stateHeading'
              )}
              body={t(
                voided ? 'matches.results.voided.intro' : 'matches.results.dispute.sentIntro'
              )}
              sectionTitle={t(
                voided ? 'matches.results.meaning.title' : 'matches.results.dispute.next'
              )}
              facts={
                voided ? (
                  <VoidedFacts
                    aria-label={t('matches.results.meaning.title')}
                    event={event}
                    resolution={resolution}
                  />
                ) : (
                  <DisputeFacts
                    aria-label={t('matches.results.dispute.next')}
                    proposal={proposal}
                    callerId={callerId}
                    timezone={timezone}
                  />
                )
              }
            >
              {scoreboard}
              {notices}
            </MatchResultHalted>
          ) : outcomeShown ? (
            <MatchResultOutcome
              event={event}
              proposal={proposal}
              callerId={callerId}
              confirmed={confirmed}
              justApproved={justApproved}
              blocked={waiting === 'ranked_blocked'}
            >
              {scoreboard}
              {notices}
            </MatchResultOutcome>
          ) : asking ? (
            <CheckResult
              event={event}
              proposal={proposal}
              callerId={callerId}
              blocked={waiting === 'ranked_blocked'}
              sentAt={moment(proposal.submitted_at)}
              confirmsAt={formatResultMoment(proposal.review_deadline_at, i18n.language, timezone, {
                short: true
              })}
            >
              {scoreboard}
              {notices}
            </CheckResult>
          ) : (
            <MatchResultSent
              proposal={proposal}
              phase={waiting}
              timezone={timezone}
              asOf={asOf}
              stakes={pendingStakes(event, proposal.sets)}
              sender={
                proposal.submitted_by === callerId
                  ? undefined
                  : { name: proposal.submitted_by_name }
              }
            >
              {scoreboard}
              {notices}
            </MatchResultSent>
          )}
          {!confirmed &&
            proposal.can_correct &&
            !canSettle &&
            (disputed || waiting === 'pending') && (
              <ButtonLink
                variant="secondary"
                size="md"
                to="/matches/$eventId/record"
                params={{ eventId }}
                search={{
                  correctionProposalId: proposal.proposal_id,
                  groupNumber: proposal.group_number
                }}
              >
                {t('matches.results.correctResult')}
              </ButtonLink>
            )}
          {!justApproved && !disputed && history}
          {!justApproved && !disputed && details}
        </article>
        {(approveShown || rejectShown || message || outcomeShown || disputed) && (
          <StickyActions data-match-action-bar="" helper={approveShown ? answerHelper : undefined}>
            {message && (
              <output
                aria-live="polite"
                {...stylex.props(screenStyles.message, screenStyles.error)}
              >
                {message}
              </output>
            )}
            {failure?.retryable && review.online && (
              <Button
                variant="secondary"
                disabled={review.pending}
                onClick={() => void review.retry()}
              >
                {t('matches.results.review.retry')}
              </Button>
            )}
            {approveShown && (
              <Button disabled={review.pending} onClick={() => void review.approve()}>
                {t(
                  review.pending
                    ? 'matches.results.review.approving'
                    : 'matches.results.check.approve'
                )}
              </Button>
            )}
            {rejectShown && (
              <Button
                variant="secondary"
                ref={rejectTrigger}
                disabled={review.pending}
                onClick={() => setRejectOpen(true)}
              >
                {t('matches.results.check.wrong')}
              </Button>
            )}
            {disputed && settleLink('lg')}
            {(outcomeShown || disputed) && (
              <Button
                variant={disputed && canSettle ? 'secondary' : 'primary'}
                size={disputed && canSettle ? 'md' : 'lg'}
                onClick={() => {
                  review.clearFeedback();
                  setDone(true);
                }}
              >
                {t('matches.results.approved.done')}
              </Button>
            )}
            {requestable && (
              <ButtonLink
                variant="ghost"
                size="md"
                to="/matches/$eventId/results/$proposalId/correction"
                params={{ eventId, proposalId: proposal.proposal_id }}
              >
                {t('matches.results.approved.requestCorrection')}
              </ButtonLink>
            )}
          </StickyActions>
        )}
        <output aria-live="polite" aria-atomic="true" {...stylex.props(s.srOnly)}>
          {justApproved &&
            t(`matches.results.approved.${confirmed ? 'confirmed' : 'pending'}Heading`)}
        </output>
      </main>
    );
  }
}

/** Frame sLXK7: the question, the score, what a yes means and when it confirms itself. */
function CheckResult({
  event,
  proposal,
  callerId,
  blocked,
  sentAt,
  confirmsAt,
  children
}: {
  event: MatchEventDetail;
  proposal: ResultProposal;
  callerId: string | null;
  blocked: boolean;
  sentAt: string;
  confirmsAt: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const name = proposal.submitted_by_name;
  return (
    <>
      <PageHeading
        title={t('matches.results.check.heading')}
        body={
          name
            ? t('matches.results.check.sentBy', { name, moment: sentAt })
            : t('matches.results.check.sentByUnknown', { moment: sentAt })
        }
      />
      {children}
      {!blocked && (
        <section aria-labelledby={headingId} {...stylex.props(screenStyles.section)}>
          <SectionHeader title={t('matches.results.meaning.title')} level={2} id={headingId} />
          <ResultMeaning
            aria-labelledby={headingId}
            meaning={resultMeaning({
              match: event,
              teams: proposal.teams,
              sets: proposal.sets,
              callerId
            })}
            extra={[
              {
                key: 'confirms',
                icon: 'hourglass',
                tone: 'amber',
                title: t('matches.results.clock.confirmsItself', { moment: confirmsAt }),
                meta: t('matches.results.clock.unlessDisputed')
              }
            ]}
          />
        </section>
      )}
    </>
  );
}

// The actions sit in the detail's sticky bar when a slot element is given (Approve above the
// secondary action); without a slot they share one wrapping row inside the card.
function ReviewActionHost({
  slot,
  empty,
  helper,
  children
}: {
  slot: HTMLElement | null | undefined;
  empty: boolean;
  helper: ReactNode;
  children: ReactNode;
}) {
  if (slot === undefined) return <div {...stylex.props(s.actionRow)}>{children}</div>;
  if (!slot || empty) return null;
  return createPortal(
    <StickyActions data-match-action-bar="" helper={helper} xstyle={shell.actionBar}>
      {children}
    </StickyActions>,
    slot
  );
}

function CompactResultSummary({
  proposal,
  statusLabel,
  timezone,
  asOf,
  halted
}: {
  proposal: ResultProposal;
  statusLabel: string;
  timezone: string;
  asOf: string;
  halted: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const now = useResultClock(asOf, {
    subject: `${proposal.proposal_id}:${proposal.version}`,
    ticking: proposal.status === 'pending'
  });
  const locale = i18n.language === 'en' ? 'en-GB' : i18n.language;
  const fullDate = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone
  });
  const submittedAt = fullDate.format(new Date(proposal.submitted_at));
  const countdown = t('matches.results.autoConfirmIn', {
    hours: reviewClock({
      submittedAt: proposal.submitted_at,
      deadlineAt: proposal.review_deadline_at,
      now
    }).hoursLeft
  });
  const teamNames = (side: 'team_a' | 'team_b') =>
    proposal.teams[side]
      .map(
        (player) =>
          (player.display_name ?? t('matches.results.unknownPlayer')) +
          (player.is_provisional ? ` (${t('player.provisional.badge')})` : '')
      )
      .join(' + ');
  const scores = proposal.sets.map((set) => `${set.team_a_games}–${set.team_b_games}`).join(' · ');

  return (
    <>
      <header {...stylex.props(s.resultHeader)}>
        <h3 {...stylex.props(s.groupHeading)}>
          {t('matches.results.group', { number: proposal.group_number })}
        </h3>
        <span
          {...stylex.props(
            s.statusBadge,
            proposal.status === 'pending'
              ? s.statusPending
              : proposal.status === 'disputed'
                ? s.statusDisputed
                : s.statusConfirmed
          )}
        >
          {statusLabel}
        </span>
      </header>
      <section aria-label={t('matches.results.setScores')} {...stylex.props(s.compactFacts)}>
        <span>
          {t('matches.results.teams.team_a')}: {teamNames('team_a')}
        </span>
        <strong>{scores}</strong>
        <span>
          {t('matches.results.teams.team_b')}: {teamNames('team_b')}
        </span>
      </section>
      <p {...stylex.props(s.resultMeta)}>
        {t('matches.results.versionLabel', { version: proposal.version })} ·{' '}
        {t('matches.results.submittedByAt', {
          name: proposal.submitted_by_name ?? t('matches.results.unknownPlayer'),
          submittedAt
        })}
      </p>
      {proposal.status === 'pending' ? (
        <div {...stylex.props(s.compactLifecycle)}>
          <p {...stylex.props(s.impactCopy)}>{t('matches.results.pendingDescription')}</p>
          <p {...stylex.props(s.approvalProgress)}>
            {t('matches.results.approvalProgress', {
              received: proposal.received_team_coverage_count,
              required: proposal.required_team_coverage_count
            })}
          </p>
          <p role="timer" aria-label={countdown} {...stylex.props(s.countdown)}>
            {countdown}
          </p>
        </div>
      ) : proposal.status === 'disputed' ? (
        halted
      ) : (
        <div {...stylex.props(s.compactLifecycle)}>
          <p {...stylex.props(s.impactCopy)}>
            {t('matches.results.confirmedAt', {
              confirmedAt: fullDate.format(new Date(proposal.confirmation!.confirmed_at))
            })}
          </p>
          {!proposal.rating_effective && (
            <p {...stylex.props(s.impactCopy)}>{t('matches.results.ratingEffectNone')}</p>
          )}
        </div>
      )}
    </>
  );
}
