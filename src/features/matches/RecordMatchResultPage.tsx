import { Button } from '../../components/ui/Button/Button';
import { Stepper } from '../../components/ui/Stepper/Stepper';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { controlStyles } from '../../components/ui/control.styles';
import { NumberField } from '@base-ui/react/number-field';
import * as stylex from '@stylexjs/stylex';
import { Card } from '../../components/ui/Card/Card';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { TextField } from '../../components/ui/TextField/TextField';
import type { MatchEventDetail } from './match-contracts';
import type { ManagementParticipant, MatchEventManagement } from './match-management-model';
import type { MatchRosterEntry } from './match-registration-model';
import type {
  MatchResultResponse,
  ResultCommandReceipt,
  ResultCommandResponse,
  ResultProposal,
  ResultSetRow,
  ResultSubmission
} from './match-result-model';
import { matchResultActionError } from './match-result-model';
import { MATCH_RESULT_CONFLICT_COPY, MATCH_RESULT_ERROR_COPY } from './match-result-error-copy';
import {
  MatchResultValidationError,
  classifyMatchResultSets,
  validateMatchResultSets
} from './match-result.validators';
import { resultGroupPlayers, resultOffsetLabel, resultPlayedOffsets } from './match-result-form';
import { correctMatchEventResult, submitMatchEventResult } from './match-result.functions';
import type { ResultAmendment } from './result-amendment-model';
import { useUpdateGuard } from '../pwa/update-guard';
import { MatchManagementUnavailable } from './MatchManagementUnavailable';
import { MatchResultPending } from './MatchResultPending';
import { MatchResultReview } from './MatchResultReview';
import { MatchResultScores } from './MatchResultFacts';
import { resultSetWins } from './result-rules';
import { matchResultStyles as s } from './match-result.styles';
import { recordResultStyles as r } from './record-match-result.styles';

type Props = {
  event: MatchEventDetail | null;
  management: MatchEventManagement | null;
  roster: MatchRosterEntry[];
  participants: ManagementParticipant[];
  proposals: ResultProposal[];
  correctionProposalId?: string;
  // A live amendment lets its corrected candidate use the correction form for a confirmed result.
  amendment?: ResultAmendment | null;
  initialGroup?: number;
  loadError?: boolean;
  onReload: () => void;
  onCorrected?: () => void | Promise<void>;
  onSubmit?: (
    options: Parameters<typeof submitMatchEventResult>[0]
  ) => Promise<MatchResultResponse<ResultSubmission>>;
  onCorrect?: (
    options: Parameters<typeof correctMatchEventResult>[0]
  ) => Promise<ResultCommandResponse<ResultCommandReceipt>>;
};
type Failure =
  | Exclude<MatchResultResponse<ResultSubmission>, { status: 'ok' }>
  | Exclude<ResultCommandResponse<ResultCommandReceipt>, { status: 'ok' }>;
const sides = ['team_a', 'team_b'] as const;
type ResultFormPlayer = Pick<ManagementParticipant, 'user_id' | 'display_name'>;

export function RecordMatchResultPage(props: Props) {
  const { t } = useTranslation();
  const {
    event,
    management,
    roster,
    participants,
    proposals,
    correctionProposalId,
    amendment,
    initialGroup,
    onReload
  } = props;
  const groups = [
    ...new Set(roster.filter((p) => p.participation === 'playing').map((p) => p.group_number))
  ]
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);
  const correctionRequested = correctionProposalId !== undefined;
  const correctionProposal = proposals.find(
    (proposal) =>
      proposal.proposal_id === correctionProposalId &&
      (proposal.can_correct || amendment?.proposal_id === proposal.proposal_id)
  );
  const [group, setGroup] = useState(
    correctionProposal?.group_number ?? initialGroup ?? groups[0] ?? 1
  );
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  if (!event || props.loadError)
    return (
      <main {...stylex.props(s.page, r.page)}>
        <p role="alert">{t('matches.results.errors.unavailable')}</p>
        <Button onClick={onReload}>{t('matches.results.reload')}</Button>
      </main>
    );
  if (
    (correctionRequested ? !correctionProposal : !management?.correction.available) ||
    event.status === 'cancelled'
  )
    return (
      <main {...stylex.props(s.page, r.page)}>
        <MatchManagementUnavailable
          reason={
            event.status === 'cancelled'
              ? 'cancelled'
              : management?.correction.available === false &&
                  management.correction.reason === 'forbidden'
                ? 'forbidden'
                : 'unavailable'
          }
        />
        <ButtonLink variant="secondary" to="/matches/$eventId" params={{ eventId: event.event_id }}>
          {t('matches.management.unavailable.backToMatch')}
        </ButtonLink>
      </main>
    );
  const players = resultGroupPlayers(roster, participants, group);
  return (
    <main
      data-result-route="record"
      data-route-chrome="navigation"
      {...stylex.props(s.page, r.page)}
    >
      <TopBar
        xstyle={r.bar}
        headingRef={heading}
        title={t(correctionRequested ? 'matches.results.correctTitle' : 'matches.results.title')}
        back={
          step > 0
            ? undefined
            : {
                to: '/matches/$eventId',
                params: { eventId: event.event_id },
                label: t('matches.management.unavailable.backToMatch')
              }
        }
        backAction={
          step > 0
            ? { label: t('matches.results.back'), onClick: () => setStep(step - 1) }
            : undefined
        }
      />
      {!correctionRequested && groups.length > 1 && (
        <label {...stylex.props(s.field)}>
          {t('matches.results.groupLabel')}
          <select
            {...stylex.props(s.input, controlStyles.size)}
            value={group}
            onChange={(e) => {
              setGroup(Number(e.target.value));
              setStep(0);
            }}
          >
            {groups.map((n) => (
              <option key={n} value={n}>
                {t('matches.results.group', { number: n })}
              </option>
            ))}
          </select>
        </label>
      )}
      {!correctionRequested && proposals.some((p) => p.group_number === group) ? (
        <MatchResultReview
          eventId={event.event_id}
          proposal={proposals.find((p) => p.group_number === group)!}
          recording
          timezone={event.timezone}
          asOf={event.as_of}
          onRefresh={onReload}
        />
      ) : correctionProposal || players.length === 4 ? (
        <ResultForm
          key={group}
          {...props}
          event={event}
          group={group}
          planned={roster.some((row) => row.group_number === group && row.planned_team)}
          players={
            correctionProposal
              ? [...correctionProposal.teams.team_a, ...correctionProposal.teams.team_b]
              : players
          }
          correctionProposal={correctionProposal}
          step={step}
          setStep={setStep}
          heading={heading}
        />
      ) : (
        <p role="alert">{t('matches.results.errors.invalidGroup')}</p>
      )}
    </main>
  );
}

function ResultForm({
  event,
  group,
  players,
  planned,
  step,
  setStep,
  heading,
  onReload,
  onSubmit = submitMatchEventResult,
  onCorrect = correctMatchEventResult,
  onCorrected,
  correctionProposal
}: Props & {
  event: MatchEventDetail;
  group: number;
  players: ResultFormPlayer[];
  /** The players are ordered by the organizer's planned pairs. */
  planned: boolean;
  correctionProposal?: ResultProposal;
  step: number;
  setStep: (step: number) => void;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const { t, i18n } = useTranslation();
  const [order, setOrder] = useState(() =>
    correctionProposal
      ? [
          ...correctionProposal.teams.team_a.map((player) => player.user_id),
          ...correctionProposal.teams.team_b.map((player) => player.user_id)
        ]
      : players.map((p) => p.user_id)
  );
  const [editing, setEditing] = useState(false);
  const stepKeys = ['players', 'score', 'review'] as const;
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current !== step) {
      previousStep.current = step;
      stepHeading.current?.focus();
    }
  }, [step]);
  const [sets, setSets] = useState<ResultSetRow[]>(() =>
    correctionProposal
      ? correctionProposal.sets.map((set) => ({ ...set }))
      : [{ position: 1, team_a_games: 0, team_b_games: 0, completed: false }]
  );
  const [date, setDate] = useState(() => correctionProposal?.played_at_local.slice(0, 10) ?? '');
  const [time, setTime] = useState(() => correctionProposal?.played_at_local.slice(11, 16) ?? '');
  const [offset, setOffset] = useState(() =>
    correctionProposal ? String(correctionProposal.played_at_offset_seconds) : ''
  );
  const [court, setCourt] = useState(() => correctionProposal?.court_label ?? '');
  const [editingPlayed, setEditingPlayed] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState<ResultSubmission | null>(null);
  const [correctionSuccess, setCorrectionSuccess] = useState<ResultCommandReceipt | null>(null);
  const [online, setOnline] = useState(true);
  const inFlight = useRef(false);
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const hasEntries =
    step > 0 ||
    sets.length > 1 ||
    sets.some((set) => set.team_a_games > 0 || set.team_b_games > 0) ||
    date !== '' ||
    time !== '' ||
    court !== '';
  // A pending submission or an unsaved score form defers any service-worker update reload.
  useUpdateGuard(!success && !correctionSuccess && (pending || hasEntries));
  const offsets = resultPlayedOffsets(date, time, event.timezone);
  const selectedOffset =
    offsets.length === 1
      ? offsets[0]
      : offset !== '' && offsets.includes(Number(offset))
        ? Number(offset)
        : undefined;
  useEffect(() => {
    const update = () => setOnline(typeof navigator === 'undefined' || navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  let outcome: ReturnType<typeof classifyMatchResultSets> | null = null;
  let scoreFailure: Failure | null = null;
  try {
    outcome = classifyMatchResultSets(sets);
  } catch (error) {
    if (error instanceof MatchResultValidationError) {
      const result = matchResultActionError({
        message: error.message,
        details: JSON.stringify(error.detail)
      });
      if (result.status !== 'ok') scoreFailure = result;
    }
  }
  const blocked =
    failure?.status === 'conflict' ||
    (failure?.status === 'error' &&
      ['group_players', 'invalid_group', 'idempotency_conflict', 'cancelled', 'forbidden'].includes(
        failure.code
      ));
  function move(next: number) {
    setStep(next);
    setFailure(null);
  }
  function showFailure(error: Failure) {
    setFailure(error);
    if (error.status === 'error') {
      if (error.detail?.set_index) setStep(1);
      if (['invalid_teams', 'duplicate_player', 'group_players'].includes(error.code)) {
        setStep(0);
        setEditing(true);
      }
    }
    heading.current?.focus();
  }
  function validateScore() {
    try {
      validateMatchResultSets(sets);
      if (selectedOffset === undefined) {
        showFailure({ status: 'error', code: 'invalid_played_at' });
        return;
      }
      move(2);
    } catch (error) {
      if (error instanceof MatchResultValidationError) {
        const result = matchResultActionError({
          message: error.message,
          details: JSON.stringify(error.detail)
        });
        if (result.status !== 'ok') showFailure(result);
      }
    }
  }
  async function submit() {
    if (inFlight.current || blocked || success || correctionSuccess) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOnline(false);
      setFailure(null);
      return;
    }
    const facts = {
      event_id: event.event_id,
      teams: { team_a: [order[0] ?? '', order[1] ?? ''], team_b: [order[2] ?? '', order[3] ?? ''] },
      sets,
      played_local: {
        local: `${date} ${time.length === 5 ? `${time}:00` : time}`,
        offset_seconds: selectedOffset
      },
      court_label: court.trim() || null
    };
    const submissionFacts = { ...facts, group_number: group };
    const correctionFacts = correctionProposal
      ? {
          ...facts,
          proposal_id: correctionProposal.proposal_id,
          expected_version: correctionProposal.version
        }
      : null;
    const payload = JSON.stringify(correctionFacts ?? submissionFacts);
    if (attempt.current?.payload !== payload)
      attempt.current = { payload, id: crypto.randomUUID() };
    inFlight.current = true;
    setPending(true);
    setFailure(null);
    try {
      if (correctionFacts) {
        const result = await onCorrect({
          data: { ...correctionFacts, request_id: attempt.current.id }
        });
        if (result.status === 'ok') {
          setCorrectionSuccess(result.value);
          try {
            await onCorrected?.();
          } catch {
            // The mutation is committed; keep the receipt visible if navigation fails.
          }
        } else showFailure(result);
      } else {
        const result = await onSubmit({
          data: { ...submissionFacts, request_id: attempt.current.id }
        });
        if (result.status === 'ok') setSuccess(result.value);
        else showFailure(result);
      }
    } catch {
      showFailure({ status: 'error', code: 'unavailable' });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  if (success)
    return (
      <MatchResultPending
        proposal={success}
        timezone={event.timezone}
        asOf={success.submitted_at}
        focusReceipt
      />
    );
  if (correctionSuccess)
    return (
      <Card render={<section />} aria-live="polite" xstyle={s.card}>
        <h2 {...stylex.props(s.heading)}>
          {t('matches.results.correctionSubmitted', { version: correctionSuccess.version })}
        </h2>
        <p {...stylex.props(s.copy)}>{t('matches.results.pendingDescription')}</p>
        <ButtonLink variant="secondary" to="/matches/$eventId" params={{ eventId: event.event_id }}>
          {t('matches.results.reviewUpdatedResult')}
        </ButtonLink>
      </Card>
    );
  const visibleFailure = failure ?? scoreFailure;
  const scoreBlocked =
    scoreFailure !== null || (failure?.status === 'error' && failure.detail?.set_index != null);
  const errorText = visibleFailure
    ? visibleFailure.status === 'conflict' && visibleFailure.code !== 'active_proposal'
      ? t(MATCH_RESULT_CONFLICT_COPY[visibleFailure.code])
      : t(
          visibleFailure.code === 'unavailable'
            ? 'pwa.offline.unconfirmed'
            : MATCH_RESULT_ERROR_COPY[visibleFailure.code]
        )
    : '';
  const rawDetail = visibleFailure?.status === 'error' ? visibleFailure.detail : undefined;
  const badSet = sets.find((set) => set.position === rawDetail?.set_index);
  // Both 6–5 inputs can be corrected; the approved UI identifies the losing
  // side's five games without changing the authoritative SQL/TS error contract.
  const detail =
    badSet?.completed && badSet.team_a_games === 6 && badSet.team_b_games === 5
      ? { ...rawDetail, side: 'team_b' as const }
      : badSet?.completed && badSet.team_a_games === 5 && badSet.team_b_games === 6
        ? { ...rawDetail, side: 'team_a' as const }
        : rawDetail;
  const wins = resultSetWins(sets);
  const friendly = event.event_type === 'friendly';
  const incomplete = outcome === 'incomplete';
  const competitiveEffect = !friendly && outcome !== null && !incomplete;
  const teamNames = sides.map((_, sideIndex) =>
    new Intl.ListFormat(i18n.language).format(
      order
        .slice(sideIndex * 2, sideIndex * 2 + 2)
        .map(
          (id) =>
            players.find((player) => player.user_id === id)?.display_name ??
            t('matches.results.unknownPlayer')
        )
    )
  );
  const preview = step > 0 && !scoreBlocked && (
    <Card
      render={<section />}
      data-result-section="outcome"
      xstyle={[
        s.card,
        r.outcome,
        competitiveEffect && r.outcomeWin,
        !friendly && incomplete && r.outcomeIncomplete
      ]}
      aria-live="polite"
      aria-atomic="true"
    >
      <span aria-hidden="true" {...stylex.props(r.outcomeIcon)}>
        {!outcome || incomplete ? '◐' : '✓'}
      </span>
      <div {...stylex.props(r.outcomeCopy)}>
        <h3 {...stylex.props(s.heading)}>
          {t(
            outcome
              ? `matches.results.record.outcome.${outcome}`
              : 'matches.results.outcome.invalid',
            {
              winnerSets: outcome === 'team_b' ? wins.team_b : wins.team_a,
              loserSets: outcome === 'team_b' ? wins.team_a : wins.team_b
            }
          )}
        </h3>
        <p {...stylex.props(s.copy)}>
          {t(
            friendly
              ? 'matches.results.ratingEffectNone'
              : competitiveEffect
                ? 'matches.results.record.ratingUnavailable'
                : 'matches.results.ratingEffectIncomplete'
          )}
        </p>
      </div>
    </Card>
  );
  const playedLabel =
    date && time
      ? `${new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T${time}Z`))} · ${time}`
      : t('matches.results.choosePlayedAt');
  function inlineError(index: number | null, side?: (typeof sides)[number]) {
    if (
      !visibleFailure ||
      visibleFailure.status !== 'error' ||
      detail?.set_index !== index ||
      (side && detail.side && detail.side !== side)
    )
      return null;
    return (
      <p
        id={index === null ? `team-error-${side}` : `set-error-${index}`}
        role="alert"
        {...stylex.props(s.error, index !== null && r.setError)}
      >
        {index === null
          ? t('matches.results.teamError', {
              team: detail.side ? t(`matches.results.teams.${detail.side}`) : '',
              message: errorText
            })
          : badSet?.completed &&
              ((badSet.team_a_games === 6 && badSet.team_b_games === 5) ||
                (badSet.team_a_games === 5 && badSet.team_b_games === 6))
            ? t('matches.results.invalidCompletedSet', {
                number: index,
                team: t(`matches.results.teams.${detail.side}`),
                score: `${badSet.team_a_games}–${badSet.team_b_games}`
              })
            : t('matches.results.setError', {
                number: index,
                team: detail.side ? t(`matches.results.teams.${detail.side}`) : '',
                message: errorText
              })}
      </p>
    );
  }
  return (
    <form
      {...stylex.props(s.form)}
      onSubmit={(e) => {
        e.preventDefault();
        if (step === 0) move(1);
        else if (step === 1) validateScore();
        else void submit();
      }}
    >
      <Stepper
        current={step + 1}
        total={stepKeys.length}
        label={`${t('matchCreate.stepOf', { current: step + 1, total: stepKeys.length })} · ${t(`matches.results.steps.${stepKeys[step]}`)}`}
      />
      <h2 ref={stepHeading} tabIndex={-1} {...stylex.props(r.sectionTitle)}>
        {t(
          step === 0
            ? 'matches.results.confirmPlayers'
            : step === 1
              ? 'matches.results.record.scoreTitle'
              : 'matches.results.record.reviewTitle'
        )}
      </h2>
      {step === 1 && (
        <p {...stylex.props(s.copy)}>
          {event.venue_name} · {t('matches.results.group', { number: group })} · {playedLabel}
          {court && ` · ${court}`}
        </p>
      )}
      <fieldset disabled={pending || blocked} {...stylex.props(s.setRow, s.form)}>
        {step === 0 && (
          <Card render={<section />} data-result-section="teams" xstyle={[s.card, r.selection]}>
            <p {...stylex.props(s.copy, r.selectionWide)}>
              {t(
                planned && !correctionProposal
                  ? 'matches.pairs.planned'
                  : 'matches.results.suggested'
              )}
            </p>
            {sides.map((side, sideIndex) => (
              <section key={side} {...stylex.props(s.teamGroup)}>
                <h3 {...stylex.props(s.label, r.plainLabel)}>
                  {t(`matches.results.teams.${side}`)}
                </h3>
                <div {...stylex.props(r.selectionNames)}>
                  {[0, 1].map((seat) => {
                    const position = sideIndex * 2 + seat;
                    const name =
                      players.find((p) => p.user_id === order[position])?.display_name ??
                      t('matches.results.unknownPlayer');
                    return editing && step === 0 ? (
                      <label key={seat} {...stylex.props(s.field)}>
                        {t('matches.results.playerSlot', {
                          team: t(`matches.results.teams.${side}`),
                          number: seat + 1
                        })}
                        <select
                          {...stylex.props(s.input, controlStyles.size)}
                          value={order[position]}
                          aria-invalid={detail?.set_index === null && detail.side === side}
                          aria-describedby={
                            detail?.set_index === null && detail.side === side
                              ? `team-error-${side}`
                              : undefined
                          }
                          onChange={(e) => {
                            const next = [...order];
                            const other = next.indexOf(e.target.value);
                            [next[position], next[other]] = [next[other]!, next[position]!];
                            setOrder(next);
                            setFailure(null);
                          }}
                        >
                          {players.map((p) => (
                            <option key={p.user_id} value={p.user_id}>
                              {p.display_name ?? t('matches.results.unknownPlayer')}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <span key={seat} {...stylex.props(s.chip)}>
                        {name}
                      </span>
                    );
                  })}
                </div>
                {inlineError(null, side)}
              </section>
            ))}
            {step === 0 && (
              <Button
                type="button"
                variant="secondary"
                xstyle={r.selectionWide}
                aria-expanded={editing}
                onClick={() => setEditing(!editing)}
              >
                {t('matches.results.changeTeams')}
              </Button>
            )}
            {step === 0 && sets.length > 1 && (
              <Button
                type="button"
                variant="secondary"
                xstyle={r.selectionWide}
                onClick={() => {
                  setSets(sets.slice(0, -1));
                  setFailure(null);
                }}
              >
                {t('matches.results.removeSet')}
              </Button>
            )}
          </Card>
        )}
        {step === 1 && (
          <>
            <section
              data-result-section="sets"
              {...stylex.props(r.sets)}
              aria-label={t('matches.results.sets')}
            >
              <div {...stylex.props(r.matchups)}>
                {teamNames.map((team, index) => (
                  <p key={sides[index]} {...stylex.props(s.copy)}>
                    {team}
                  </p>
                ))}
              </div>
              {sets.map((set, index) => (
                <fieldset
                  key={set.position}
                  {...stylex.props(s.setRow)}
                  aria-describedby={
                    detail?.set_index === set.position ? `set-error-${set.position}` : undefined
                  }
                >
                  <legend {...stylex.props(s.srOnly)}>
                    {t('matches.results.setNumber', { number: set.position })}
                  </legend>
                  <div {...stylex.props(r.setCard)}>
                    <div {...stylex.props(r.setHeading)}>
                      <span aria-hidden="true" {...stylex.props(s.label, r.plainLabel)}>
                        {t('matches.results.setNumber', { number: set.position })}
                      </span>
                      <button
                        type="button"
                        {...stylex.props(
                          s.stateControl,
                          controlStyles.size,
                          controlStyles.focusRing
                        )}
                        aria-pressed={set.completed}
                        aria-label={`${t(
                          detail?.set_index === set.position
                            ? 'matches.results.setState.invalid'
                            : set.completed
                              ? 'matches.results.setState.complete'
                              : 'matches.results.setState.inProgress'
                        )} · ${t('matches.results.setStateLabel', { number: set.position })}`}
                        onClick={() => {
                          setSets(
                            sets.map((row, i) =>
                              i === index ? { ...row, completed: !row.completed } : row
                            )
                          );
                          setFailure(null);
                        }}
                      >
                        <span
                          {...stylex.props(
                            s.statePill,
                            detail?.set_index === set.position
                              ? s.neutral
                              : set.completed
                                ? s.positive
                                : s.neutral,
                            detail?.set_index === set.position && s.invalidState
                          )}
                        >
                          {t(
                            detail?.set_index === set.position
                              ? 'matches.results.setState.invalid'
                              : set.completed
                                ? 'matches.results.setState.complete'
                                : 'matches.results.setState.inProgress'
                          )}
                        </span>
                      </button>
                    </div>
                    <div {...stylex.props(r.matchups, r.scorePair)}>
                      {sides.map((side) => (
                        <NumberField.Root
                          key={side}
                          min={0}
                          max={7}
                          step={1}
                          value={set[`${side}_games`]}
                          onValueChange={(value) => {
                            setSets(
                              sets.map((row, i) =>
                                i === index ? { ...row, [`${side}_games`]: value ?? 0 } : row
                              )
                            );
                            setFailure(null);
                          }}
                        >
                          <label htmlFor={`score-${index}-${side}`} {...stylex.props(s.srOnly)}>
                            {t(`matches.results.teams.${side}`)}
                          </label>
                          <p aria-hidden="true" {...stylex.props(s.copy, r.mobileScoreLabel)}>
                            {teamNames[side === 'team_a' ? 0 : 1]}
                          </p>
                          <NumberField.Group {...stylex.props(r.field)}>
                            <NumberField.Decrement
                              aria-label={t('matches.results.decrease', {
                                number: set.position,
                                team: t(`matches.results.teams.${side}`)
                              })}
                              {...stylex.props(
                                r.stepButton,
                                controlStyles.size,
                                controlStyles.focusRing
                              )}
                            >
                              −
                            </NumberField.Decrement>
                            <NumberField.Input
                              id={`score-${index}-${side}`}
                              {...stylex.props(s.compactNumber, r.number, controlStyles.focusRing)}
                              aria-invalid={
                                detail?.set_index === set.position &&
                                (detail.side === side || detail.side === null)
                              }
                              aria-describedby={
                                detail?.set_index === set.position
                                  ? `set-error-${set.position}`
                                  : undefined
                              }
                            />
                            <NumberField.Increment
                              aria-label={t('matches.results.increase', {
                                number: set.position,
                                team: t(`matches.results.teams.${side}`)
                              })}
                              {...stylex.props(
                                r.stepButton,
                                controlStyles.size,
                                controlStyles.focusRing
                              )}
                            >
                              +
                            </NumberField.Increment>
                          </NumberField.Group>
                        </NumberField.Root>
                      ))}
                    </div>
                    {inlineError(set.position)}
                  </div>
                </fieldset>
              ))}
              {[2, 3]
                .filter((position) => position > sets.length)
                .map((position) => (
                  <div key={position} {...stylex.props(r.setCard, r.setHeading)}>
                    <span {...stylex.props(s.label, r.plainLabel)}>
                      {t('matches.results.setNumber', { number: position })}
                    </span>
                    <button
                      type="button"
                      aria-label={`${t('matches.results.setState.notPlayed')} · ${t('matches.results.setNumber', { number: position })} · ${t(position === sets.length + 1 ? 'matches.results.addSet' : 'matches.results.setStateLabel', { number: position })}`}
                      disabled={position !== sets.length + 1 || !sets.at(-1)?.completed}
                      {...stylex.props(s.stateControl, controlStyles.size, controlStyles.focusRing)}
                      onClick={() =>
                        setSets([
                          ...sets,
                          { position, team_a_games: 0, team_b_games: 0, completed: false }
                        ])
                      }
                    >
                      <span {...stylex.props(s.statePill, s.neutral)}>
                        {t(
                          position === sets.length + 1
                            ? 'matches.results.addSet'
                            : 'matches.results.setState.notPlayed'
                        )}
                      </span>
                    </button>
                  </div>
                ))}
            </section>
            <Card render={<section />} data-result-section="details" xstyle={s.card}>
              <h2 {...stylex.props(s.heading)}>{t('matches.results.matchDetails')}</h2>
              <div {...stylex.props(s.inputField)}>
                <span>{t('matches.results.playedAtLabel')}</span>
                <details open={editingPlayed}>
                  <summary
                    {...stylex.props(s.summary)}
                    onClick={(e) => {
                      e.preventDefault();
                      setEditingPlayed(!editingPlayed);
                    }}
                  >
                    {playedLabel}
                  </summary>
                  <label {...stylex.props(s.field)}>
                    {t('matches.results.playedAt', { timezone: event.timezone })}
                    <input
                      {...stylex.props(s.input, controlStyles.size)}
                      type="datetime-local"
                      required
                      value={date && time ? `${date}T${time}` : ''}
                      onBlur={() => {
                        if (date && time) setEditingPlayed(false);
                      }}
                      onChange={(e) => {
                        const [nextDate, nextTime] = e.target.value.split('T');
                        setDate(nextDate ?? '');
                        setTime(nextTime ?? '');
                        setOffset('');
                        setFailure(null);
                      }}
                    />
                  </label>
                </details>
              </div>
              {offsets.length > 1 && (
                <label {...stylex.props(s.field)}>
                  {t('matches.results.playedAtOffset')}
                  <select
                    {...stylex.props(s.input, controlStyles.size)}
                    required
                    value={offset}
                    onChange={(e) => setOffset(e.target.value)}
                  >
                    <option value="">{t('matches.results.chooseOffset')}</option>
                    {offsets.map((n) => (
                      <option key={n} value={n}>
                        {resultOffsetLabel(n)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <TextField
                label={t('matches.results.courtLabel')}
                maxLength={100}
                value={court}
                onChange={(e) => setCourt(e.target.value)}
              />
            </Card>
          </>
        )}
        {step === 2 && (
          <>
            <MatchResultScores sets={sets} teamNames={teamNames} />
            {preview}
            <Card
              render={<section />}
              data-result-section="facts"
              xstyle={[s.card, r.recapCard]}
              aria-label={t('matches.results.matchRecap')}
            >
              <dl {...stylex.props(s.recap, r.recap)}>
                <div {...stylex.props(s.fact, r.fact)}>
                  <dt {...stylex.props(s.label, r.plainLabel)}>{t('matches.results.community')}</dt>
                  <dd {...stylex.props(s.factValue)}>{event.community_name}</dd>
                </div>
                <div {...stylex.props(s.fact, r.fact)}>
                  <dt {...stylex.props(s.label, r.plainLabel)}>
                    {t('matches.results.venueGroup')}
                  </dt>
                  <dd {...stylex.props(s.factValue)}>
                    {event.venue_name} · {t('matches.results.group', { number: group })}
                  </dd>
                </div>
                <div {...stylex.props(s.fact, r.fact)}>
                  <dt {...stylex.props(s.label, r.plainLabel)}>
                    {t('matches.results.playedAtLabel')}
                  </dt>
                  <dd {...stylex.props(s.factValue)}>{playedLabel}</dd>
                </div>
                <div {...stylex.props(s.fact, r.fact)}>
                  <dt {...stylex.props(s.label, r.plainLabel)}>{t('matches.results.court')}</dt>
                  <dd {...stylex.props(s.factValue)}>
                    {court || t('matches.results.notProvided')}
                  </dd>
                </div>
                <div {...stylex.props(s.fact, r.fact)}>
                  <dt {...stylex.props(s.label, r.plainLabel)}>{t('matches.results.eventType')}</dt>
                  <dd {...stylex.props(s.factValue)}>
                    {t(
                      event.event_type === 'friendly'
                        ? 'matches.results.friendlyType'
                        : event.competition_status === 'ranked'
                          ? 'matches.results.competitiveType'
                          : event.competition_status === 'unranked'
                            ? 'matches.results.record.competitiveUnranked'
                            : 'matches.results.record.competitive'
                    )}
                  </dd>
                </div>
              </dl>
            </Card>
            <p {...stylex.props(s.copy)}>{t('matches.results.record.confirmationNote')}</p>
          </>
        )}
        {step === 1 && preview}
      </fieldset>
      {step === 1 && scoreBlocked && (
        <p {...stylex.props(s.copy)}>
          {t('matches.results.correctSet', { number: detail?.set_index ?? 1 })}
        </p>
      )}
      <output hidden={!pending && !failure} aria-live="polite" aria-atomic="true">
        {pending ? t('matches.results.submitting') : errorText}
      </output>
      {!online && (
        <output aria-live="polite" {...stylex.props(s.error)}>
          {t('matches.results.review.offlineDraft')}
        </output>
      )}
      {failure?.status === 'conflict' && failure.code === 'active_proposal' && (
        <p>
          {t('matches.results.versionLabel', { version: failure.active_version })} ·{' '}
          {t('matches.results.reviewDeadline', {
            deadline: new Intl.DateTimeFormat(i18n.language, {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: event.timezone
            }).format(new Date(failure.review_deadline_at))
          })}
        </p>
      )}
      {failure?.status === 'conflict' && failure.code !== 'active_proposal' && (
        <output aria-live="polite" {...stylex.props(s.error)}>
          {t('matches.results.conflicts.currentProposal', {
            version: failure.current_version,
            status: t(`matches.results.lifecycleStatus.${failure.current_status}`)
          })}
        </output>
      )}
      <MatchResultNavigation
        step={step}
        blocked={blocked}
        pending={pending}
        disabled={!online || (step > 0 && scoreBlocked)}
        correcting={!!correctionProposal}
        onBack={() => move(step - 1)}
        onReload={onReload}
      />
    </form>
  );
}

function MatchResultNavigation({
  step,
  blocked,
  pending,
  disabled,
  correcting,
  onBack,
  onReload
}: {
  step: number;
  blocked: boolean;
  pending: boolean;
  disabled: boolean;
  correcting: boolean;
  onBack: () => void;
  onReload: () => void;
}) {
  const { t } = useTranslation();
  return (
    <StickyActions as="footer" layout="row" xstyle={r.footer} data-result-section="actions">
      {blocked ? (
        <Button onClick={onReload}>{t('matches.results.reload')}</Button>
      ) : (
        <>
          {step > 0 && (
            <Button variant="secondary" xstyle={r.footerBack} disabled={pending} onClick={onBack}>
              {t('matches.results.back')}
            </Button>
          )}
          <Button type="submit" busy={pending} disabled={disabled} xstyle={r.footerNext}>
            {t(
              pending
                ? correcting
                  ? 'matches.results.correcting'
                  : 'matches.results.submitting'
                : step === 0
                  ? 'matches.results.confirmTeams'
                  : step === 1
                    ? 'matches.results.record.reviewAction'
                    : correcting
                      ? 'matches.results.correctSubmit'
                      : 'matches.results.submit'
            )}
          </Button>
        </>
      )}
    </StickyActions>
  );
}
