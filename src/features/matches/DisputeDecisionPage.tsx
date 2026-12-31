import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { Notice } from '../../components/ui/Notice/Notice';
import { OptionCard } from '../../components/ui/OptionCard/OptionCard';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TextAreaField } from '../../components/ui/TextField/TextAreaField';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { useUpdateGuard } from '../pwa/update-guard';
import { MatchUnavailable } from './MatchReadFailure';
import { MatchResultRankedBlocked } from './MatchResultRankedBlocked';
import { MatchResultScoreboard } from './MatchResultScoreboard';
import type { ResultCorrectionsData } from './MatchResultCorrections';
import type { MatchEventDetail } from './match-contracts';
import { matchResultDisputeStyles as d } from './match-result-dispute.styles';
import type { ResultProposal } from './match-result-model';
import { resultScreenStyles as s } from './match-result-screen.styles';
import { resolveResultDispute } from './result-amendment.functions';
import {
  disputeReasonKey,
  formatResultMoment,
  pendingStakes,
  resultOutcome,
  resultPhase,
  scoreText,
  shortName,
  singleLine
} from './result-rules';
import { useMatchResultFreshness } from './use-match-result-freshness';
import { useCorrectionCommand } from './use-result-correction-command';
import { useAwaitingRead } from './awaiting-result-read';
import { AwaitingReadNote } from './AwaitingReadNote';

const REASON_LIMIT = 500;

type Decision = 'correct' | 'uphold' | 'void';
export type SettledDecision = Exclude<Decision, 'correct'>;

type Props = {
  event: MatchEventDetail | null;
  loadError: boolean;
  proposalId: string;
  proposals: ResultProposal[];
  proposalsError: boolean;
  corrections: ResultCorrectionsData;
  onRefresh: () => void | Promise<void>;
  onSettled: (decision: SettledDecision) => void | Promise<void>;
};

/**
 * Frames CWJkF, s4xrbl and UIcZb: the community admin's own page for a disputed first result. The
 * admin flag only picks what is shown; `resolve_result_dispute` authorizes the command again.
 */
export function DisputeDecisionPage(props: Props) {
  const { event, loadError, proposals, proposalsError, corrections, onRefresh } = props;
  const proposal = proposals.find((item) => item.proposal_id === props.proposalId);
  if (!event) return <MatchUnavailable loadError={loadError} onRetry={onRefresh} />;
  // Nothing about the result for anybody but a community admin.
  if (!corrections.isAdmin || !proposal)
    return <MatchUnavailable loadError={proposalsError} onRetry={onRefresh} />;
  return <Decide {...props} event={event} proposal={proposal} />;
}

function Decide({
  event,
  proposal,
  proposals,
  corrections,
  onRefresh,
  onSettled
}: Props & { event: MatchEventDetail; proposal: ResultProposal }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const sidesId = useId();
  const decisionId = useId();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const command = useCorrectionCommand(onRefresh, event);
  const awaiting = useAwaitingRead(event.event_id, event.as_of);
  useMatchResultFreshness({ eventId: event.event_id, asOf: event.as_of, proposals, onRefresh });
  const [picked, setPicked] = useState<Decision | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<'required' | 'tooLong' | null>(null);
  useUpdateGuard(command.pending || reason.length > 0);
  // A new score must be read before it is decided.
  const [firstVersion] = useState(proposal.version);
  const [seenVersion, setSeenVersion] = useState(proposal.version);
  if (proposal.version !== seenVersion) {
    setSeenVersion(proposal.version);
    setPicked(null);
  }

  const resolutions = corrections.resolutions ?? [];
  const resolution = resolutions.find(
    (item) =>
      item.proposal_id === proposal.proposal_id &&
      item.candidate_version === proposal.version &&
      item.resolution_kind === 'first_confirmation'
  );
  const phase = resultPhase(proposal, { now: Date.parse(event.as_of), resolutions });
  const decision: Decision = picked ?? (proposal.can_correct ? 'correct' : 'uphold');
  const feedback = command.feedback;
  // Our own decision keeps the form until the match opens.
  const open = phase === 'disputed' || command.pending || feedback?.kind === 'done';
  const stakes = pendingStakes(event, proposal.sets);
  const moment = (instant: string, options?: { dateOnly: boolean }) =>
    formatResultMoment(instant, i18n.language, event.timezone, options);
  const name = (value: string | null) => shortName(value) ?? t('matches.results.unknownPlayer');
  const back = {
    to: '/matches/$eventId' as const,
    params: { eventId: event.event_id },
    label: t('matches.results.back')
  };

  async function send(value: SettledDecision) {
    const justification = singleLine(reason);
    const problem = !justification
      ? 'required'
      : justification.length > REASON_LIMIT
        ? 'tooLong'
        : null;
    if (problem) {
      setReasonError(problem);
      reasonRef.current?.focus();
      return;
    }
    const sent = await command.run(
      {
        resolve: proposal.proposal_id,
        version: proposal.version,
        decision: value,
        justification
      },
      (commandId) =>
        resolveResultDispute({
          data: {
            proposal_id: proposal.proposal_id,
            expected_base_confirmation_id: null,
            expected_candidate_version: proposal.version,
            decision: value,
            justification,
            command_id: commandId
          }
        }),
      'matches.corrections.feedback.resolved'
    );
    if (sent) await onSettled(value);
  }

  const scoreboard = (
    <MatchResultScoreboard
      proposal={proposal}
      neutral
      title={event.venue_name}
      place={[
        moment(proposal.played_at_utc, { dateOnly: true }),
        t('matches.results.group', { number: proposal.group_number }),
        event.competition_status === 'ranked' && t('matches.competition.ranked')
      ]
        .filter(Boolean)
        .join(' · ')}
      phase={phase}
    />
  );

  const evidence = proposal.dispute_evidence;
  const sides: Fact[] = [
    {
      key: 'sent',
      icon: 'send',
      title: t('matches.results.settle.sent', {
        name: name(proposal.submitted_by_name),
        score: scoreText(proposal.sets, 'team_a')
      }),
      meta: moment(proposal.submitted_at)
    }
  ];
  if (evidence)
    sides.push({
      key: 'disputed',
      icon: 'flag',
      tone: 'red',
      title: t(`matches.results.settle.says.${disputeReasonKey(evidence.reason_code)}`, {
        name: name(evidence.rejector_name)
      }),
      meta: evidence.reason_note && `“${evidence.reason_note}”`
    });

  const outcome = resultOutcome(proposal.teams, proposal.sets, null);
  const keepHint =
    outcome.code === 'win'
      ? t('matches.results.settle.keepWin', {
          first: outcome.winners[0] ?? t('matches.results.unknownPlayer'),
          second: outcome.winners[1] ?? t('matches.results.unknownPlayer')
        })
      : t(`matches.results.settle.${outcome.code === 'draw' ? 'keepDraw' : 'keepIncomplete'}`);

  return (
    <main data-result-route="dispute" data-route-chrome="navigation" {...stylex.props(s.page)}>
      <TopBar titleAs="p" title={t('matches.results.settle.title')} back={back} />
      <div {...stylex.props(s.content)}>
        <PageHeading
          title={t('matches.results.settle.heading')}
          body={
            open
              ? t(
                  `matches.results.settle.${stakes === 'level_league' ? 'intro' : stakes === 'level' ? 'introLevels' : 'introNone'}`
                )
              : undefined
          }
        />
        {feedback && feedback.kind !== 'done' && (
          <Notice tone="warning" role="alert">
            {t(feedback.copy)}
          </Notice>
        )}
        {proposal.version !== firstVersion && (
          <Notice tone="warning" render={<output />}>
            {t('matches.results.check.scoreChanged')}
          </Notice>
        )}
        {!open && resolution && (
          <Notice tone="neutral">
            {t('matches.corrections.resolvedBy', {
              decision: t(`matches.corrections.decisions.${resolution.decision}`),
              justification: resolution.justification
            })}
          </Notice>
        )}
        {!open && !resolution && (
          <Notice tone="neutral">{t('matches.results.settle.notDisputed')}</Notice>
        )}
        {scoreboard}
        <MatchResultRankedBlocked eventId={event.event_id} proposal={proposal} withoutCorrection />
        {corrections.amendmentsError ? (
          <LoadError
            title={t('matches.corrections.unavailable')}
            headingLevel={2}
            onRetry={onRefresh}
          />
        ) : (
          open && (
            <>
              <section aria-labelledby={sidesId} {...stylex.props(s.section)}>
                <SectionHeader
                  title={t('matches.results.settle.bothSides')}
                  level={2}
                  id={sidesId}
                />
                <FactList aria-labelledby={sidesId} facts={sides} />
              </section>
              <section aria-labelledby={decisionId} {...stylex.props(s.section)}>
                <SectionHeader
                  title={t('matches.results.settle.decision')}
                  level={2}
                  id={decisionId}
                />
                <RadioGroup
                  aria-labelledby={decisionId}
                  disabled={command.pending}
                  value={decision}
                  onValueChange={(value) => {
                    setPicked(value);
                    setReasonError(null);
                    command.clearFeedback();
                  }}
                  {...stylex.props(d.decisions)}
                >
                  {proposal.can_correct && (
                    <OptionCard
                      value="correct"
                      title={t('matches.results.settle.correct')}
                      meta={t('matches.results.settle.correctHint')}
                    />
                  )}
                  <OptionCard
                    value="uphold"
                    title={t('matches.results.settle.keep')}
                    meta={keepHint}
                  />
                  <OptionCard
                    value="void"
                    title={t('matches.results.settle.void')}
                    meta={t('matches.results.settle.voidHint')}
                  />
                </RadioGroup>
                {decision !== 'correct' && (
                  <TextAreaField
                    key={decision}
                    id={`${id}-reason`}
                    textareaRef={reasonRef}
                    tall
                    counter
                    required
                    maxLength={REASON_LIMIT}
                    disabled={command.pending}
                    label={t(
                      `matches.results.settle.${decision === 'void' ? 'voidReason' : 'keepReason'}`
                    )}
                    helper={t('matches.results.dispute.noteRequired')}
                    error={reasonError && t(`matches.corrections.dialog.text.${reasonError}`)}
                    value={reason}
                    onValueChange={(value) => {
                      setReason(value);
                      setReasonError(null);
                    }}
                  />
                )}
              </section>
            </>
          )
        )}
      </div>
      {!corrections.amendmentsError && (
        <StickyActions
          helper={
            awaiting ? <AwaitingReadNote /> : open ? t('matches.results.settle.logged') : undefined
          }
        >
          {!open ? (
            <ButtonLink to="/matches/$eventId" params={{ eventId: event.event_id }}>
              {t('matches.results.approved.done')}
            </ButtonLink>
          ) : decision === 'correct' ? (
            <ButtonLink
              disabled={awaiting}
              to="/matches/$eventId/record"
              params={{ eventId: event.event_id }}
              search={{
                correctionProposalId: proposal.proposal_id,
                groupNumber: proposal.group_number
              }}
            >
              {t('matches.results.settle.continue')}
            </ButtonLink>
          ) : (
            <Button
              variant={decision === 'void' ? 'destructiveSolid' : 'primary'}
              busy={command.pending || awaiting}
              focusableWhenDisabled
              onClick={() => void send(decision)}
            >
              {t(`matches.results.settle.${decision === 'void' ? 'voidAction' : 'keepAction'}`)}
            </Button>
          )}
        </StickyActions>
      )}
    </main>
  );
}
