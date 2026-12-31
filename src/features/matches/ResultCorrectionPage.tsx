import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { Notice } from '../../components/ui/Notice/Notice';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { MatchEventDetail } from './match-contracts';
import type { ResultPlayer, ResultProposal, ResultRejectionReason } from './match-result-model';
import { resultScreenStyles as s } from './match-result-screen.styles';
import { MatchResultHalted, VoidedFacts } from './MatchResultDispute';
import { MatchUnavailable } from './MatchReadFailure';
import { MatchResultAmendmentCard } from './MatchResultAmendmentCard';
import type { ResultCorrectionsData } from './MatchResultCorrections';
import { MatchResultRejectDialog } from './MatchResultRejectDialog';
import { MatchResultScoreboard } from './MatchResultScoreboard';
import { compareResults } from './result-comparison';
import { canRequestResultCorrection } from './result-correction-entitlements';
import type { ResultAmendment, ResultAmendmentCategory } from './result-amendment-model';
import {
  cancelResultAmendment,
  requestResultAmendment,
  reviewResultAmendment
} from './result-amendment.functions';
import {
  correctionActorName,
  formatResultMoment,
  pendingStakes,
  resultPhase,
  scoreText,
  shortName,
  viewerSide
} from './result-rules';
import { ResultComparisonFacts } from './ResultComparisonFacts';
import { ResultCorrectionForm } from './ResultCorrectionForm';
import { useMatchResultFreshness } from './use-match-result-freshness';
import { useApplyingPoll, useCorrectionCommand } from './use-result-correction-command';
import { useAwaitingRead } from './awaiting-result-read';
import { AwaitingReadNote } from './AwaitingReadNote';
import { useResultClock } from './use-result-clock';

const LIVE = new Set(['requested', 'proposal_pending', 'disputed', 'approved_pending_repair']);

type Props = {
  event: MatchEventDetail | null;
  loadError: boolean;
  proposalId: string;
  proposals: ResultProposal[];
  proposalsError: boolean;
  corrections: ResultCorrectionsData;
  onRefresh: () => void | Promise<void>;
  /** The request is stored and the viewer may enter the right score. */
  onEnterScore: (amendmentId: string, groupNumber: number) => void | Promise<void>;
};

/**
 * Frames adujr, N6dNk, U9710 and s5TRC: one address for a correction, from the request to the
 * check. The open correction of the result picks the state; the server grants every command.
 */
export function ResultCorrectionPage(props: Props) {
  const { t } = useTranslation();
  const { event, loadError, proposals, proposalsError, corrections, onRefresh } = props;
  if (!event) return <MatchUnavailable loadError={loadError} onRetry={onRefresh} />;
  const proposal = proposals.find((item) => item.proposal_id === props.proposalId);
  const open = corrections.amendments.some(
    (item) => item.proposal_id === props.proposalId && LIVE.has(item.lifecycle)
  );
  // A voided result takes no more corrections, and says so to whoever reads it.
  const voided =
    proposal !== undefined &&
    resultPhase(proposal, {
      now: Date.parse(event.as_of),
      resolutions: corrections.resolutions ?? [],
      amendments: corrections.amendments
    }) === 'voided';
  if (
    !proposal ||
    (!open &&
      !voided &&
      !corrections.amendmentsError &&
      (proposal.status !== 'confirmed' ||
        !canRequestResultCorrection(
          proposal,
          event.creator_id,
          corrections.callerId ?? null,
          corrections.isAdmin
        )))
  )
    return <MatchUnavailable loadError={proposalsError} onRetry={onRefresh} />;
  // Without the corrections an open one would look like none: offer no form then.
  if (corrections.amendmentsError)
    return (
      <Screen eventId={event.event_id}>
        <div {...stylex.props(s.content)}>
          <LoadError
            title={t('matches.corrections.unavailable')}
            headingLevel={1}
            onRetry={onRefresh}
          />
        </div>
      </Screen>
    );
  return (
    <Correction
      key={proposal.proposal_id}
      {...props}
      event={event}
      proposal={proposal}
      voided={voided}
    />
  );
}

function Screen({ eventId, children }: { eventId: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main data-result-route="correction" data-route-chrome="navigation" {...stylex.props(s.page)}>
      <TopBar
        titleAs="p"
        title={t('matches.corrections.page.title')}
        back={{
          to: '/matches/$eventId',
          params: { eventId },
          label: t('matches.results.back')
        }}
      />
      {children}
    </main>
  );
}

function Correction({
  event,
  proposal,
  proposals,
  corrections,
  onRefresh,
  onEnterScore,
  voided
}: Props & { event: MatchEventDetail; proposal: ResultProposal; voided: boolean }) {
  const { t, i18n } = useTranslation();
  const changesId = useId();
  const nextId = useId();
  const command = useCorrectionCommand(onRefresh, event);
  const awaiting = useAwaitingRead(event.event_id, event.as_of);
  const busy = command.pending || awaiting;
  useMatchResultFreshness({ eventId: event.event_id, asOf: event.as_of, proposals, onRefresh });
  const callerId = corrections.callerId ?? null;
  const own = corrections.amendments.filter((item) => item.proposal_id === proposal.proposal_id);
  const amendment = own.find((item) => LIVE.has(item.lifecycle)) ?? null;
  useApplyingPoll(amendment?.pending_application === true, onRefresh);
  // The correction of this visit, so its end is said instead of an empty form.
  const [seen, setSeen] = useState(amendment?.amendment_id ?? null);
  if (amendment && amendment.amendment_id !== seen) setSeen(amendment.amendment_id);
  const applied =
    !amendment && own.some((i) => i.amendment_id === seen && i.lifecycle === 'applied');
  const [sent, setSent] = useState<{
    category: ResultAmendmentCategory;
    reason: string;
  } | null>(null);
  const [disputeSent, setDisputeSent] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const rejectTrigger = useRef<HTMLButtonElement>(null);
  const [resolveOpen, setResolveOpen] = useState(false);
  const resolveTrigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const candidate = amendment?.candidate ?? null;
  // A new score must be read before it is answered.
  const [firstVersion, setFirstVersion] = useState(candidate?.version ?? null);
  if (candidate && firstVersion === null) setFirstVersion(candidate.version);
  const scoreChanged =
    candidate !== null && firstVersion !== null && candidate.version !== firstVersion;
  const now = useResultClock(event.as_of, {
    subject: `${proposal.proposal_id}:${candidate?.version ?? 0}`,
    ticking: amendment?.lifecycle === 'proposal_pending'
  });

  const lifecycle = amendment?.lifecycle;
  const view = voided
    ? 'voided'
    : lifecycle === 'approved_pending_repair'
      ? 'applying'
      : lifecycle === 'disputed'
        ? 'disputed'
        : lifecycle === 'proposal_pending' && candidate
          ? candidate.caller_decision === 'approve' && !amendment!.can_approve
            ? 'answered'
            : 'check'
          : applied
            ? 'applied'
            : sent
              ? 'sent'
              : amendment
                ? 'requested'
                : 'form';
  // A new state takes focus on its heading; the first one keeps the page's own.
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view || rejectOpen) return;
    shown.current = view;
    heading.current?.focus();
  }, [view, rejectOpen]);

  const players = new Map<string, ResultPlayer>();
  for (const item of proposals)
    for (const player of [...item.teams.team_a, ...item.teams.team_b])
      players.set(player.user_id, player);
  const person = (id: string): ResultPlayer =>
    players.get(id) ?? { user_id: id, display_name: null, is_provisional: false };
  const pair = ([first, second]: [string, string]): [ResultPlayer, ResultPlayer] => [
    person(first),
    person(second)
  ];
  const fullName = (id: string) => person(id).display_name;
  const anAdmin = t('matches.results.anAdmin');
  const actorName = (id: string) => correctionActorName(id, players, event, anAdmin);
  const firstName = (id: string) => {
    const name = actorName(id);
    return name === anAdmin ? name : (shortName(name) ?? t('matches.results.unknownPlayer'));
  };

  const moment = (instant: string, options?: { dateOnly?: boolean; short?: boolean }) =>
    formatResultMoment(instant, i18n.language, event.timezone, options);
  const place = (playedAt: string) =>
    [
      moment(playedAt, { dateOnly: true }),
      t('matches.results.group', { number: proposal.group_number }),
      event.competition_status === 'ranked' && t('matches.competition.ranked')
    ]
      .filter(Boolean)
      .join(' · ');
  const official = (
    <MatchResultScoreboard
      proposal={proposal}
      callerId={callerId}
      title={event.venue_name}
      place={place(proposal.played_at_utc)}
      phase="confirmed"
    />
  );
  const corrected = candidate && {
    teams: { team_a: pair(candidate.teams.team_a), team_b: pair(candidate.teams.team_b) },
    sets: candidate.sets
  };
  const correctedBoard = corrected && (
    <MatchResultScoreboard
      proposal={corrected}
      callerId={callerId}
      title={event.venue_name}
      place={place(candidate.played_at_utc)}
      phase={view === 'applying' ? 'confirming' : 'pending'}
    />
  );

  const feedback = command.feedback;
  const failure = feedback && feedback.kind !== 'done' ? t(feedback.copy) : null;
  const notice = (
    <>
      {failure && !rejectOpen && (
        <Notice tone="warning" role="alert">
          {failure}
        </Notice>
      )}
      {awaiting && <AwaitingReadNote />}
    </>
  );
  const doneLink = (variant: 'primary' | 'secondary') => (
    <ButtonLink
      variant={variant}
      size={variant === 'secondary' ? 'md' : 'lg'}
      to="/matches/$eventId"
      params={{ eventId: event.event_id }}
    >
      {t('matches.corrections.page.done')}
    </ButtonLink>
  );
  const done = doneLink('primary');
  const stays: Fact = {
    key: 'stays',
    icon: 'check',
    tone: 'green',
    title: t('matches.corrections.page.resultStays'),
    meta: t('matches.corrections.page.resultStaysHint')
  };

  function request(category: ResultAmendmentCategory, reason: string) {
    const confirmationId = proposal.confirmation?.confirmation_id;
    if (!confirmationId) return;
    const mayEnter = corrections.isAdmin || callerId === event.creator_id;
    let amendmentId: string | null = null;
    void command
      .run(
        { request: proposal.proposal_id, confirmationId, category, reason },
        async (commandId) => {
          const response = await requestResultAmendment({
            data: {
              proposal_id: proposal.proposal_id,
              expected_confirmation_id: confirmationId,
              reason,
              category,
              command_id: commandId
            }
          });
          if (response.status === 'ok') {
            amendmentId = response.value.amendment_id;
            if (!mayEnter) setSent({ category, reason });
          }
          return response;
        },
        'matches.corrections.feedback.requested'
      )
      .then((stored) => {
        if (stored && mayEnter && amendmentId)
          return onEnterScore(amendmentId, proposal.group_number);
        return undefined;
      });
  }

  function answer(
    decision: 'approve' | 'reject',
    reasonCode: ResultRejectionReason | null,
    reasonNote: string | null
  ) {
    if (!amendment || !candidate) return Promise.resolve(false);
    return command.run(
      {
        amendment: amendment.amendment_id,
        version: candidate.version,
        decision,
        reasonCode,
        reasonNote
      },
      async (commandId) => {
        const response = await reviewResultAmendment({
          data: {
            amendment_id: amendment.amendment_id,
            expected_base_confirmation_id: amendment.base_confirmation_id,
            expected_candidate_version: candidate.version,
            decision,
            reason_code: reasonCode,
            reason_note: reasonNote,
            command_id: commandId
          }
        });
        if (response.status === 'ok' && decision === 'reject') setDisputeSent(true);
        return response;
      },
      decision === 'approve'
        ? 'matches.corrections.feedback.approved'
        : 'matches.corrections.feedback.rejected'
    );
  }

  function cancelButton(item: ResultAmendment) {
    return (
      <Button
        variant="secondary"
        size="md"
        busy={busy}
        focusableWhenDisabled
        onClick={() =>
          void command.run(
            { cancel: item.amendment_id },
            (commandId) =>
              cancelResultAmendment({
                data: { amendment_id: item.amendment_id, command_id: commandId }
              }),
            'matches.corrections.feedback.canceled'
          )
        }
      >
        {t('matches.corrections.cancel')}
      </Button>
    );
  }

  function content() {
    if (view === 'voided')
      return (
        <>
          <div {...stylex.props(s.content)}>
            <MatchResultHalted
              headingRef={heading}
              title={t('matches.results.voided.heading')}
              body={t('matches.results.voided.intro')}
              sectionTitle={t('matches.results.meaning.title')}
              facts={
                <VoidedFacts
                  aria-label={t('matches.results.meaning.title')}
                  event={event}
                  resolution={
                    own.find((item) => item.resolution?.decision === 'void')?.resolution ??
                    corrections.resolutions?.find(
                      (item) =>
                        item.proposal_id === proposal.proposal_id && item.decision === 'void'
                    )
                  }
                />
              }
            >
              <MatchResultScoreboard
                proposal={proposal}
                callerId={callerId}
                title={event.venue_name}
                place={place(proposal.played_at_utc)}
                phase="voided"
              />
            </MatchResultHalted>
          </div>
          <StickyActions>{done}</StickyActions>
        </>
      );

    if (view === 'form')
      return (
        <ResultCorrectionForm
          mayEnter={corrections.isAdmin || callerId === event.creator_id}
          pending={command.pending}
          held={awaiting}
          onSubmit={request}
        >
          {notice}
          {official}
        </ResultCorrectionForm>
      );

    if (view === 'sent' || view === 'requested') {
      const category = amendment ? amendment.category : sent!.category;
      const reason = amendment ? amendment.reason : sent!.reason;
      const mine = !amendment || amendment.requester_id === callerId;
      const said: Fact = {
        key: 'said',
        icon: 'pencil',
        title: mine
          ? category
            ? t(`matches.corrections.page.youSaid.${category}`)
            : t('matches.corrections.page.youAsked')
          : t(`matches.corrections.page.${category ? `says.${category}` : 'asked'}`, {
              name: firstName(amendment.requester_id)
            }),
        meta: `“${reason}”`
      };
      const mayEnter = amendment?.can_submit_candidate === true;
      return (
        <>
          <div {...stylex.props(s.content)}>
            <PageHeading
              headingRef={heading}
              title={t(`matches.corrections.page.${mine ? 'sentHeading' : 'requestedHeading'}`)}
              body={t(`matches.corrections.page.${mayEnter ? 'nextYou' : 'nextOther'}`)}
            />
            {notice}
            {official}
            <section aria-labelledby={nextId} {...stylex.props(s.section)}>
              <SectionHeader title={t('matches.corrections.page.next')} level={2} id={nextId} />
              <FactList
                aria-labelledby={nextId}
                facts={[
                  said,
                  stays,
                  {
                    key: 'check',
                    icon: 'hourglass',
                    tone: 'amber',
                    title: t('matches.corrections.page.playersCheck'),
                    meta: t('matches.corrections.page.playersCheckHint')
                  }
                ]}
              />
            </section>
          </div>
          <StickyActions>
            {mayEnter ? (
              <ButtonLink
                disabled={awaiting}
                to="/matches/$eventId/record"
                params={{ eventId: event.event_id }}
                search={{
                  correctionProposalId: proposal.proposal_id,
                  groupNumber: proposal.group_number,
                  amendmentId: amendment.amendment_id
                }}
              >
                {t('matches.corrections.submitCandidate')}
              </ButtonLink>
            ) : (
              done
            )}
            {view === 'requested' && amendment?.can_cancel && cancelButton(amendment)}
          </StickyActions>
        </>
      );
    }

    if (view === 'applied')
      return (
        <>
          <div {...stylex.props(s.content)}>
            <PageHeading headingRef={heading} title={t('matches.corrections.lifecycle.applied')} />
            {official}
          </div>
          <StickyActions>{done}</StickyActions>
        </>
      );

    const item = amendment!;
    if (view === 'disputed')
      return (
        <>
          <div {...stylex.props(s.content)}>
            <PageHeading
              headingRef={heading}
              title={
                disputeSent
                  ? t('matches.results.dispute.sentHeading')
                  : t('matches.corrections.lifecycle.disputed')
              }
              body={t('matches.corrections.page.disputedBody')}
            />
            {notice}
            {official}
            <MatchResultAmendmentCard
              amendment={item}
              event={event}
              names={players}
              isAdmin={corrections.isAdmin}
              onRefresh={onRefresh}
              onCorrectionPage
              resolveControl={{
                open: resolveOpen,
                onOpenChange: setResolveOpen,
                triggerRef: resolveTrigger
              }}
            />
          </div>
          <StickyActions>
            {item.can_resolve && item.candidate ? (
              <>
                <Button
                  ref={resolveTrigger}
                  busy={awaiting}
                  focusableWhenDisabled
                  onClick={() => setResolveOpen(true)}
                >
                  {t('matches.corrections.resolve.open')}
                </Button>
                {doneLink('secondary')}
              </>
            ) : (
              done
            )}
          </StickyActions>
        </>
      );

    const comparison = compareResults(
      {
        teams: {
          team_a: proposal.teams.team_a.map((player) => player.user_id),
          team_b: proposal.teams.team_b.map((player) => player.user_id)
        },
        sets: proposal.sets,
        playedAtUtc: proposal.played_at_utc,
        courtLabel: proposal.court_label
      },
      {
        teams: candidate!.teams,
        sets: candidate!.sets,
        playedAtUtc: candidate!.played_at_utc,
        courtLabel: candidate!.court_label
      },
      callerId
    );
    const elapsed = now >= Date.parse(candidate!.review_deadline_at);
    const confirms: Fact = {
      key: 'confirms',
      icon: 'hourglass',
      tone: 'amber',
      title: elapsed
        ? t('matches.results.clock.confirming')
        : t('matches.results.clock.confirmsItself', {
            moment: moment(candidate!.review_deadline_at, { short: true })
          }),
      meta: !elapsed && t('matches.results.clock.unlessDisputed')
    };
    const sender = actorName(candidate!.submitted_by);
    const sentAt = moment(candidate!.submitted_at);
    const approveShown = view === 'check' && item.can_approve && !elapsed;
    const rejectShown = view === 'check' && item.can_reject && !elapsed;
    return (
      <>
        <div {...stylex.props(s.content)}>
          <PageHeading
            headingRef={heading}
            title={t(
              view === 'check'
                ? 'matches.corrections.page.checkHeading'
                : view === 'answered'
                  ? 'matches.results.approved.pendingHeading'
                  : 'matches.corrections.page.applying'
            )}
            body={
              view === 'answered'
                ? t('matches.results.approved.pendingIntro')
                : view === 'applying'
                  ? t('matches.corrections.page.currentStaysApplying')
                  : sender
                    ? t('matches.corrections.page.sentBy', { name: sender, moment: sentAt })
                    : t('matches.results.check.sentByUnknown', { moment: sentAt })
            }
          />
          {notice}
          {scoreChanged && view === 'check' && (
            <Notice tone="warning" render={<output />}>
              {t('matches.results.check.scoreChanged')}
            </Notice>
          )}
          {correctedBoard}
          <section aria-labelledby={changesId} {...stylex.props(s.section)}>
            <SectionHeader title={t('matches.corrections.page.changes')} level={2} id={changesId} />
            <ResultComparisonFacts
              aria-labelledby={changesId}
              comparison={comparison}
              match={event}
              sets={candidate!.sets}
              names={fullName}
              viewerId={callerId}
              extra={view === 'applying' ? [] : [confirms]}
            />
          </section>
        </div>
        <StickyActions
          helper={view === 'applying' ? undefined : t('matches.corrections.page.currentStays')}
        >
          {approveShown && (
            <Button
              busy={busy}
              focusableWhenDisabled
              onClick={() => void answer('approve', null, null)}
            >
              {t('matches.corrections.page.approve')}
            </Button>
          )}
          {rejectShown && (
            <Button
              variant="secondary"
              size="md"
              ref={rejectTrigger}
              busy={busy}
              focusableWhenDisabled
              onClick={() => {
                command.clearFeedback();
                setRejectOpen(true);
              }}
            >
              {t('matches.results.check.wrong')}
            </Button>
          )}
          {!approveShown && !rejectShown && done}
        </StickyActions>
      </>
    );
  }

  return (
    <Screen eventId={event.event_id}>
      {content()}
      {rejectOpen && candidate && (
        <MatchResultRejectDialog
          score={scoreText(candidate.sets, viewerSide(corrected!.teams, callerId))}
          submitterName={firstName(candidate.submitted_by)}
          stakes={pendingStakes(event, candidate.sets)}
          notice={t('matches.corrections.page.disputePauses')}
          triggerRef={rejectTrigger}
          fallbackFocusRef={heading}
          pending={command.pending}
          feedbackMessage={failure}
          onClose={() => setRejectOpen(false)}
          onSubmit={(reasonCode, note) => answer('reject', reasonCode, note)}
        />
      )}
    </Screen>
  );
}
