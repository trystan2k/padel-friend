import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Button } from '../../components/ui/Button/Button';
import { Disclosure } from '../../components/ui/Disclosure/Disclosure';
import { Notice } from '../../components/ui/Notice/Notice';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { MatchEventDetail } from './match-contracts';
import type { ResultCorrectionsData } from './MatchResultCorrections';
import { DisputeFacts, MatchResultHalted, VoidedFacts } from './MatchResultDispute';
import { MatchResultOutcome } from './MatchResultOutcome';
import { MatchResultSent } from './MatchResultSent';
import { MatchResultRankedBlocked } from './MatchResultRankedBlocked';
import { MatchResultRejectDialog } from './MatchResultRejectDialog';
import { MatchResultScoreboard } from './MatchResultScoreboard';
import type { ResultProposal, ResultRejectionReason } from './match-result-model';
import { resultScreenStyles as screenStyles } from './match-result-screen.styles';
import { canRequestResultCorrection } from './result-correction-entitlements';
import {
  disputeReasonKey,
  formatResultMoment,
  pendingStakes,
  resultMeaning,
  resultPhase,
  resultView,
  shortName,
  scoreText,
  viewerSide,
  whoCanAnswer
} from './result-rules';
import { ResultMeaning } from './ResultMeaning';
import { useResultClock } from './use-result-clock';
import { matchResultReviewStyles as s, matchResultStyles as base } from './match-result.styles';
import { useMatchResultReview } from './use-match-result-review';
import { useAwaitingRead } from './awaiting-result-read';
import { AwaitingReadNote } from './AwaitingReadNote';

/** What the single-result detail knows and the card does not: it then shows the screens. */
export type ResultScreen = {
  event: MatchEventDetail;
  isAdmin: boolean;
  /** The match overview, closed under the screen. */
  details: ReactNode;
  /** The normal match page around the card, for every state without a screen of its own. */
  page: (card: ReactNode) => ReactNode;
  /** What the admin has just decided; `page` carries it itself, the result's screen repeats it. */
  notice?: ReactNode;
  /**
   * With several groups the page lists them all, so it gives way only to what the viewer has just
   * answered, and "Done" or "Back" returns to it.
   */
  onlyAnswers?: boolean;
};

export function MatchResultReview({
  eventId,
  proposal,
  timezone,
  asOf,
  actionSlot,
  screen,
  event: groupEvent,
  reportLink = false,
  callerId = null,
  disputes,
  onRefresh
}: {
  eventId: string;
  proposal: ResultProposal;
  timezone: string;
  asOf: string;
  /** Names the card's scoreboard, on the match page. */
  event?: MatchEventDetail;
  /** Several groups: a confirmed card links to its report itself. */
  reportLink?: boolean;
  /**
   * With several groups, the detail's sticky bar takes the actions of the one that waits for the
   * viewer (null until the slot mounts); omitted, they stay in the card.
   */
  actionSlot?: HTMLElement | null;
  screen?: ResultScreen;
  /** The viewer, for the helper and the screens. */
  callerId?: string | null;
  /** The admin decisions of the match, and whether the viewer settles this dispute. */
  disputes?: Pick<ResultCorrectionsData, 'resolutions' | 'isAdmin' | 'amendmentsError'> &
    Partial<Pick<ResultCorrectionsData, 'amendments'>>;
  onRefresh: () => void | Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const matchEvent = groupEvent ?? screen?.event;
  const [rejectOpen, setRejectOpen] = useState(false);
  const rejectTrigger = useRef<HTMLButtonElement>(null);
  const resultCard = useRef<HTMLElement>(null);
  const haltedHeading = useRef<HTMLHeadingElement>(null);
  const review = useMatchResultReview({ proposal, asOf, onRefresh });
  // The actions on screen are older than a stored answer: held until the next read.
  const awaiting = useAwaitingRead(proposal.event_id, asOf);
  const busy = review.pending || awaiting;
  // "Done" leaves the screen for the normal match page; a later version is a new question.
  const [doneVersion, setDoneVersion] = useState<number | null>(null);
  const done = doneVersion === proposal.version;
  useEffect(() => {
    if (done) resultCard.current?.focus();
  }, [done]);
  // A dispute that has been settled since is no longer news.
  const justDisputed =
    (proposal.status === 'pending' || proposal.status === 'disputed') &&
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
  const amendments = disputes?.amendments ?? [];
  const phase = resultPhase(proposal, { now, resolutions, amendments });
  const voided = phase === 'voided';
  // A first result is voided by a decision; a confirmed one by an applied correction.
  const resolution = voided
    ? (resolutions.find(
        (item) =>
          item.proposal_id === proposal.proposal_id && item.candidate_version === proposal.version
      ) ??
      amendments.find(
        (item) =>
          item.proposal_id === proposal.proposal_id &&
          item.lifecycle === 'applied' &&
          item.resolution?.decision === 'void'
      )?.resolution ??
      undefined)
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
        disabled={awaiting}
        to="/matches/$eventId/results/$proposalId/dispute"
        params={{ eventId, proposalId: proposal.proposal_id }}
      >
        {t('matches.results.settle.link')}
      </ButtonLink>
    );
  const stale = review.feedback?.kind === 'stale' ? review.feedback : null;
  const canReviewCurrent = stale !== null && proposal.version >= stale.version;
  const fullDate = (instant: string) => moment(instant);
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

  const pending = proposal.status === 'pending';
  const moment = (instant: string, options?: { dateOnly?: boolean; short?: boolean }) =>
    formatResultMoment(instant, i18n.language, timezone, options);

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
    <Disclosure title={t('matches.results.timelineTitle')}>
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
                  submittedAt: fullDate(entry.submitted_at)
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
    </Disclosure>
  );

  // A disputed or voided result: why, what happens now, and what the viewer may do about it.
  const haltedCard = (proposal.status === 'disputed' || voided) && (
    <div {...stylex.props(s.compactLifecycle)}>
      {voided ? (
        <VoidedFacts
          aria-label={t('matches.results.meaning.title')}
          event={{
            competition_status: matchEvent?.competition_status ?? null,
            league_name: matchEvent?.league_name ?? null,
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
          disabled={awaiting}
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
        matchEvent ?? { event_type: 'competitive', competition_status: null },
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

  // Past the deadline the answer is closed, whatever the last read still allows.
  const answerable = phase !== 'confirming';
  const place = [
    moment(proposal.played_at_utc, { dateOnly: true }),
    t('matches.results.group', { number: proposal.group_number }),
    matchEvent?.event_type === 'friendly' && t('matches.results.entry.friendly'),
    matchEvent?.competition_status === 'ranked' && t('matches.competition.ranked')
  ]
    .filter(Boolean)
    .join(' · ');
  // What a waiting result says to whoever is not being asked here; the sticky bar says the rest.
  const waitingText =
    phase === 'confirming'
      ? t('matches.results.clock.confirmingSentence')
      : phase === 'pending'
        ? t('matches.results.clock.confirmsItselfSentence', {
            moment: moment(proposal.review_deadline_at)
          })
        : null;
  const waitingLines = [
    proposal.caller_decision === 'approve'
      ? t('matches.results.approved.pendingIntro')
      : !showApprove &&
        (proposal.submitted_by_name
          ? t('matches.results.sent.by', { name: shortName(proposal.submitted_by_name) })
          : t('matches.results.sent.byUnknown')),
    (actionSlot === undefined || !showApprove || !answerable) && waitingText
  ]
    .filter(Boolean)
    .join(' ');

  const card = (
    <article
      ref={resultCard}
      aria-label={t('matches.results.group', { number: proposal.group_number })}
      tabIndex={-1}
      data-result-status={proposal.status}
      // With several groups the card's blocks are blocks of the page (frames vdSg7 and TRc3h).
      {...stylex.props(screenStyles.section, reportLink && s.groupBlocks)}
    >
      <div {...stylex.props(screenStyles.section)}>
        <MatchResultScoreboard
          proposal={proposal}
          callerId={callerId}
          title={matchEvent?.venue_name}
          place={place}
          phase={phase}
        />
        {reportLink && proposal.status === 'confirmed' && !voided && (
          <TextLink
            to="/matches/$eventId/groups/$groupId"
            params={{ eventId, groupId: proposal.proposal_id }}
          >
            {t('statistics.detail.report.title')}
          </TextLink>
        )}
      </div>
      {haltedCard}
      {pending && waitingLines && <p {...stylex.props(screenStyles.message)}>{waitingLines}</p>}
      {pending && showApprove && phase === 'pending' && matchEvent && (
        <Disclosure title={t('matches.results.meaning.title')}>
          <ResultMeaning
            aria-label={t('matches.results.meaning.title')}
            meaning={resultMeaning({
              match: matchEvent,
              teams: proposal.teams,
              sets: proposal.sets,
              callerId
            })}
          />
        </Disclosure>
      )}
      {/* A blocked result has its correction in the warning below. */}
      {pending && proposal.can_correct && !proposal.ranked_blocked && (
        <ButtonLink
          variant="secondary"
          size="md"
          disabled={awaiting}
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
      {history}
      {awaiting && <AwaitingReadNote />}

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
          disabled={awaiting}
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
          busy={busy}
          focusableWhenDisabled
          onClick={() => void review.retry()}
        >
          {t('matches.results.review.retry')}
        </Button>
      )}
      {pending &&
        answerable &&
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
            helper={showApprove && waitingText}
          >
            {showApprove && (
              <Button
                xstyle={actionStyle}
                busy={busy}
                focusableWhenDisabled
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
                size={actionSlot === undefined ? undefined : 'md'}
                xstyle={actionStyle}
                ref={rejectTrigger}
                busy={busy}
                focusableWhenDisabled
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
    </article>
  );

  if (!screen) return card;
  // Outside the screen and the page, so a refresh that swaps them keeps the open dialog.
  return (
    <>
      {renderScreen(screen)}
      {dialog}
    </>
  );

  function renderScreen({
    event,
    isAdmin,
    details,
    page,
    notice,
    onlyAnswers = false
  }: ResultScreen) {
    const recorded =
      review.feedback?.kind === 'recorded' &&
      review.feedback.decision === 'approve' &&
      review.feedback.version === proposal.version
        ? review.feedback
        : null;
    // The viewer's own yes, while the server's state still agrees with the answer it gave.
    const justApproved =
      recorded?.status === 'confirmed' || (recorded?.status === 'pending' && pending);
    // Disputed or voided: nothing to answer, the screen says what happened.
    const halted = voided || proposal.status === 'disputed' || justDisputed;
    const nothingToSay = onlyAnswers
      ? !justApproved && !justDisputed
      : !pending && !justApproved && !halted;
    if (done || nothingToSay) return page(card);
    const finish = () => {
      review.clearFeedback();
      setDoneVersion(proposal.version);
    };

    const confirmed = justApproved && recorded?.status === 'confirmed';
    const waiting = phase === 'ranked_blocked' ? phase : phase === 'confirming' ? phase : 'pending';
    const view = resultView(proposal, callerId);
    const outcomeShown =
      !halted && (justApproved || (view === 'answered' && waiting !== 'confirming'));
    const asking =
      !halted &&
      !outcomeShown &&
      waiting !== 'confirming' &&
      (view === 'check' || view === 'dispute_only');
    const scoreChanged = stale !== null;
    // After a change, the buttons come back only with the new score on screen.
    const actionable = asking && review.online && (!scoreChanged || canReviewCurrent);
    const approveShown = actionable && showApprove;
    const rejectShown = actionable && showReject;
    const sent = !halted && !outcomeShown && !asking;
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
        phase={voided ? 'voided' : halted ? 'disputed' : confirmed ? 'confirmed' : waiting}
      />
    );
    const notices = (
      <>
        {!confirmed && !voided && (
          <MatchResultRankedBlocked
            eventId={eventId}
            proposal={proposal}
            disabled={awaiting}
            withoutCorrection={halted}
          />
        )}
        {halted && disputes?.amendmentsError && (
          // Without the decisions a voided result cannot be told from a disputed one.
          <Notice tone="error" role="alert">
            {t('matches.corrections.unavailable')}
          </Notice>
        )}
        {scoreChanged && !confirmed && !halted && (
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
      !voided &&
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
            sent || (halted && !justDisputed)
              ? 'matches.detail.barTitle'
              : 'matches.results.check.title'
          )}
          back={onlyAnswers ? undefined : { to: '/matches', label: t('matches.back') }}
          backAction={
            onlyAnswers ? { label: t('matches.results.back'), onClick: finish } : undefined
          }
        />
        <article
          ref={resultCard}
          id={`result-group-${proposal.group_number}`}
          tabIndex={-1}
          aria-label={t('matches.results.group', { number: proposal.group_number })}
          data-result-status={
            confirmed
              ? 'confirmed'
              : justDisputed || proposal.status === 'disputed'
                ? 'disputed'
                : proposal.status
          }
          {...stylex.props(screenStyles.content)}
        >
          {notice}
          {halted ? (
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
              confirmsAt={moment(proposal.review_deadline_at, { short: true })}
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
            (halted || waiting === 'pending') && (
              <ButtonLink
                variant="secondary"
                size="md"
                disabled={awaiting}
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
          {!justApproved && !halted && history}
          {!justApproved && !halted && details}
        </article>
        {(approveShown || rejectShown || message || outcomeShown || halted) && (
          <StickyActions
            data-match-action-bar=""
            helper={awaiting ? <AwaitingReadNote /> : approveShown ? answerHelper : undefined}
          >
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
                size="md"
                busy={busy}
                focusableWhenDisabled
                onClick={() => void review.retry()}
              >
                {t('matches.results.review.retry')}
              </Button>
            )}
            {approveShown && (
              <Button busy={busy} focusableWhenDisabled onClick={() => void review.approve()}>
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
                size="md"
                ref={rejectTrigger}
                busy={busy}
                focusableWhenDisabled
                onClick={() => setRejectOpen(true)}
              >
                {t('matches.results.check.wrong')}
              </Button>
            )}
            {halted && settleLink('lg')}
            {(outcomeShown || halted) && (
              <Button
                variant={halted && canSettle ? 'secondary' : 'primary'}
                size={halted && canSettle ? 'md' : 'lg'}
                onClick={finish}
              >
                {t('matches.results.approved.done')}
              </Button>
            )}
            {requestable && (
              <ButtonLink
                variant="ghost"
                size="md"
                disabled={awaiting}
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
    <StickyActions data-match-action-bar="" helper={helper}>
      {children}
    </StickyActions>,
    slot
  );
}
