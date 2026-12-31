import * as stylex from '@stylexjs/stylex';
import { useHoldPageReread } from '../../lib/page-reread';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Card } from '../../components/ui/Card/Card';
import { Notice } from '../../components/ui/Notice/Notice';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SelectField } from '../../components/ui/SelectField/SelectField';
import type { SetScoreHandle } from '../../components/ui/SetScore/SetScore';
import { Stepper } from '../../components/ui/Stepper/Stepper';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { MatchEventDetail } from './match-contracts';
import type { ManagementParticipant, MatchEventManagement } from './match-management-model';
import type { MatchRosterEntry } from './match-registration-model';
import { MATCH_RESULT_CONFLICT_COPY, MATCH_RESULT_ERROR_COPY } from './match-result-error-copy';
import { resultGroupPlayers } from './match-result-form';
import type { ResultProposal } from './match-result-model';
import { MatchManagementUnavailable } from './MatchManagementUnavailable';
import type { ResultCorrectionsData } from './MatchResultCorrections';
import { MatchResultReview } from './MatchResultReview';
import { MatchResultSent } from './MatchResultSent';
import { resultScreenStyles } from './match-result-screen.styles';
import { matchResultStyles as base } from './match-result.styles';
import { RecordPlayersStep } from './RecordPlayersStep';
import { RecordReviewStep } from './RecordReviewStep';
import { RecordScoreStep, scoreSides, shownError } from './RecordScoreStep';
import { recordResultStyles as s } from './record-match-result.styles';
import type { ResultAmendment } from './result-amendment-model';
import { ResultPlayedSheet } from './ResultPlayedSheet';
import { formatResultMoment, pendingStakes } from './result-rules';
import { useRecordResult, type RecordCommands, type RecordPlayer } from './use-record-result';

type Props = RecordCommands & {
  event: MatchEventDetail | null;
  management: MatchEventManagement | null;
  roster: MatchRosterEntry[];
  participants: ManagementParticipant[];
  proposals: ResultProposal[];
  /** The viewer, whose pair is shown first and called "You". */
  callerId?: string | null;
  correctionProposalId?: string;
  // A live amendment lets its corrected candidate use the correction form for a confirmed result.
  amendment?: ResultAmendment | null;
  /** The decisions of the match, so a sent result says what it is now. */
  corrections?: ResultCorrectionsData;
  initialGroup?: number;
  loadError?: boolean;
  onReload: () => void | Promise<void>;
};

const STEPS = ['players', 'score', 'review'] as const;
const HEADINGS = [
  'matches.results.confirmPlayers',
  'matches.results.record.scoreTitle',
  'matches.results.entry.reviewHeading'
] as const;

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
  if (!event || props.loadError)
    return (
      <Page>
        <div {...stylex.props(s.content)}>
          <p role="alert">{t('matches.results.errors.unavailable')}</p>
          <Button onClick={onReload}>{t('matches.results.reload')}</Button>
        </div>
      </Page>
    );
  if (
    (correctionRequested ? !correctionProposal : !management?.correction.available) ||
    event.status === 'cancelled'
  )
    return (
      <Page>
        <div {...stylex.props(s.content)}>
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
          <ButtonLink
            variant="secondary"
            to="/matches/$eventId"
            params={{ eventId: event.event_id }}
          >
            {t('matches.management.unavailable.backToMatch')}
          </ButtonLink>
        </div>
      </Page>
    );
  const picker =
    !correctionRequested && groups.length > 1 ? (
      <SelectField
        label={t('matches.results.groupLabel')}
        value={group}
        onChange={(e) => setGroup(Number(e.target.value))}
      >
        {groups.map((n) => (
          <option key={n} value={n}>
            {t('matches.results.group', { number: n })}
          </option>
        ))}
      </SelectField>
    ) : null;
  const sent = correctionRequested ? undefined : proposals.find((p) => p.group_number === group);
  const players = resultGroupPlayers(roster, participants, group);
  if (sent || !(correctionProposal || players.length === 4))
    return (
      <Page>
        <TopBar
          title={t(correctionRequested ? 'matches.results.correctTitle' : 'matches.results.title')}
          back={{
            to: '/matches/$eventId',
            params: { eventId: event.event_id },
            label: t('matches.management.unavailable.backToMatch')
          }}
        />
        <div {...stylex.props(s.content)}>
          {picker}
          {sent ? (
            <MatchResultReview
              eventId={event.event_id}
              proposal={sent}
              callerId={props.callerId}
              disputes={props.corrections}
              event={event}
              timezone={event.timezone}
              asOf={event.as_of}
              onRefresh={onReload}
            />
          ) : (
            <p role="alert">{t('matches.results.errors.invalidGroup')}</p>
          )}
        </div>
      </Page>
    );
  return (
    <RecordForm
      key={group}
      {...props}
      event={event}
      group={group}
      picker={picker}
      planned={roster.some((row) => row.group_number === group && row.planned_team)}
      players={
        correctionProposal
          ? [...correctionProposal.teams.team_a, ...correctionProposal.teams.team_b]
          : players
      }
      correctionProposal={correctionProposal}
    />
  );
}

// Keeps one identity, so it takes focus once, when the receipt appears.
const focusOnMount = (node: HTMLHeadingElement | null) => node?.focus();

function Page({ children }: { children: ReactNode }) {
  return (
    <main data-result-route="record" data-route-chrome="navigation" {...stylex.props(s.page)}>
      {children}
    </main>
  );
}

function RecordForm({
  event,
  group,
  players,
  planned,
  picker,
  callerId = null,
  correctionProposal,
  amendment,
  onReload,
  onSubmit,
  onCorrect,
  onPreview,
  onSent
}: Props & {
  event: MatchEventDetail;
  group: number;
  players: RecordPlayer[];
  planned: boolean;
  picker: ReactNode;
  correctionProposal?: ResultProposal;
}) {
  const { t, i18n } = useTranslation();
  // The page is keyed by the read's time: another read would drop the typed score.
  useHoldPageReread();
  const record = useRecordResult({
    event,
    group,
    players,
    callerId,
    correctionProposal,
    onSubmit,
    onCorrect,
    onPreview,
    onSent
  });
  const { step, failure, pending, blocked, success, correctionSuccess, score } = record;
  const [editing, setEditing] = useState(false);
  // `count` remounts the sheet, so every opening starts from the saved values.
  const [sheet, setSheet] = useState({ open: false, count: 0 });
  const heading = useRef<HTMLHeadingElement>(null);
  const playedRow = useRef<HTMLButtonElement>(null);
  const sets = useRef<(SetScoreHandle | null)[]>([]);
  const { focus } = record;
  useEffect(() => {
    if (!focus) return;
    if (focus.target === 'heading') heading.current?.focus();
    else if (focus.target === 'played') playedRow.current?.focus();
    else sets.current[focus.target]?.focus();
  }, [focus]);

  const title = t(correctionProposal ? 'matches.results.correctTitle' : 'matches.results.title');
  const matchLink = {
    to: '/matches/$eventId',
    params: { eventId: event.event_id }
  } as const;
  const topBar = (
    <TopBar
      titleAs={correctionSuccess ? 'h1' : 'p'}
      title={title}
      back={
        step > 0 && !success && !correctionSuccess
          ? undefined
          : { ...matchLink, label: t('matches.management.unavailable.backToMatch') }
      }
      backAction={
        step > 0 && !success && !correctionSuccess
          ? {
              label: t('matches.results.back'),
              onClick: () => record.move(step - 1),
              disabled: pending
            }
          : undefined
      }
    />
  );
  if (success)
    return (
      <Page>
        {topBar}
        <div {...stylex.props(resultScreenStyles.content)}>
          <MatchResultSent
            proposal={success}
            phase="pending"
            timezone={event.timezone}
            asOf={success.submitted_at}
            stakes={pendingStakes(event, record.score.sets)}
            headingRef={focusOnMount}
          />
        </div>
      </Page>
    );
  if (correctionSuccess)
    return (
      <Page>
        {topBar}
        <div {...stylex.props(s.content)}>
          <Card render={<section />} aria-live="polite">
            <h2 {...stylex.props(base.heading)}>
              {t('matches.results.correctionSubmitted', { version: correctionSuccess.version })}
            </h2>
            <p {...stylex.props(base.copy)}>{t('matches.results.pendingDescription')}</p>
            <ButtonLink variant="secondary" {...matchLink}>
              {t('matches.results.reviewUpdatedResult')}
            </ButtonLink>
          </Card>
        </div>
      </Page>
    );

  const message = failure
    ? failure.status === 'conflict' && failure.code !== 'active_proposal'
      ? t(MATCH_RESULT_CONFLICT_COPY[failure.code])
      : t(
          failure.code === 'unavailable'
            ? 'pwa.offline.unconfirmed'
            : MATCH_RESULT_ERROR_COPY[failure.code]
        )
    : '';
  const refusedSet = record.failedSet !== null ? message : '';
  const refusedPlayed = record.playedFailure ? message : null;
  const teamError =
    step === 0 &&
    failure?.status === 'error' &&
    ['invalid_teams', 'duplicate_player', 'group_players'].includes(failure.code)
      ? { side: failure.detail?.side ?? null, message }
      : null;
  // A refusal shown beside its own field is not repeated above the button.
  const general = failure && !refusedSet && !refusedPlayed && !teamError ? message : '';

  // The first wrong set the player can see, named by the helper.
  const wrong = score.rows.find((row) => shownError(record, row) !== null);
  let helper: string | undefined = t('matches.results.entry.nothingSent');
  if (step === 1 && wrong) {
    const set = record.entry.sets[wrong.position];
    const [first, second] = scoreSides(record.people, callerId).map((side) => set[side]);
    helper = t(
      shownError(record, wrong) === 'client' && wrong.error === 'range'
        ? 'matches.results.entry.fixSet'
        : 'matches.results.entry.fixSetShort',
      { number: wrong.position + 1, score: `${first}–${second}` }
    );
  }
  if (step === 2) helper = record.online ? undefined : t('matches.results.review.offlineDraft');

  const playedAt =
    record.instant &&
    formatResultMoment(`${record.played.date}T${record.played.time}:00Z`, i18n.language, 'UTC');
  const body =
    step === 2
      ? [
          event.community_name,
          event.event_type === 'friendly'
            ? t('matches.results.entry.friendly')
            : (event.league_name ??
              (event.competition_status === 'unranked' ? t('matches.results.globalRating') : null))
        ]
          .filter(Boolean)
          .join(' · ')
      : [
          playedAt || formatResultMoment(event.starts_at, i18n.language, event.timezone),
          t('matches.results.group', { number: group })
        ].join(' · ');

  function openSheet() {
    setSheet(({ count }) => ({ open: true, count: count + 1 }));
  }
  async function submit() {
    if (step === 0) record.move(1);
    else if (step === 1) record.reviewScore();
    else if (!(await record.send())) openSheet();
  }

  return (
    <Page>
      {topBar}
      <form
        noValidate
        {...stylex.props(s.form)}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div {...stylex.props(s.content, step === 2 && s.contentWide)}>
          <Stepper
            current={step + 1}
            total={STEPS.length}
            label={`${t('matchCreate.stepOf', { current: step + 1, total: STEPS.length })} · ${t(`matches.results.steps.${STEPS[step]!}`)}`}
          />
          <PageHeading headingRef={heading} title={t(HEADINGS[step]!)} body={body} />
          {amendment && (
            <Notice tone="neutral">
              {amendment.category
                ? `${t(`matches.corrections.page.categories.${amendment.category}`)}: “${amendment.reason}”`
                : t('matches.corrections.page.requested', { reason: amendment.reason })}
            </Notice>
          )}
          <fieldset disabled={pending || blocked} {...stylex.props(s.fields)}>
            {step === 0 && (
              <>
                {picker}
                <RecordPlayersStep
                  people={record.people}
                  players={players}
                  order={record.order}
                  onOrderChange={record.setOrder}
                  callerId={callerId}
                  planned={planned && !correctionProposal}
                  editing={editing || teamError !== null}
                  onToggleEditing={() => setEditing(!editing)}
                  teamError={teamError}
                />
              </>
            )}
            {step === 1 && (
              <RecordScoreStep
                record={record}
                callerId={callerId}
                refused={refusedSet}
                handles={sets}
              />
            )}
            {step === 2 && (
              <RecordReviewStep
                record={record}
                event={event}
                group={group}
                callerId={callerId}
                refusedPlayed={refusedPlayed}
                playedRef={playedRow}
                onChangePlayed={openSheet}
              />
            )}
          </fieldset>
        </div>
        <StickyActions as="footer" helper={helper} data-result-section="actions">
          <output
            hidden={!pending && !general}
            aria-live="polite"
            aria-atomic="true"
            {...stylex.props(s.status, !pending && s.statusError)}
          >
            {pending ? t('matches.results.submitting') : general}
          </output>
          {failure?.status === 'conflict' && (
            <p {...stylex.props(s.status)}>
              {failure.code === 'active_proposal'
                ? `${t('matches.results.versionLabel', { version: failure.active_version })} · ${t(
                    'matches.results.reviewDeadline',
                    {
                      deadline: formatResultMoment(
                        failure.review_deadline_at,
                        i18n.language,
                        event.timezone
                      )
                    }
                  )}`
                : t('matches.results.conflicts.currentProposal', {
                    version: failure.current_version,
                    status: t(`matches.results.lifecycleStatus.${failure.current_status}`)
                  })}
            </p>
          )}
          {blocked ? (
            <Button onClick={onReload}>{t('matches.results.reload')}</Button>
          ) : (
            <Button
              type="submit"
              busy={pending}
              focusableWhenDisabled={pending}
              disabled={step === 2 && !record.online}
            >
              {t(
                pending
                  ? correctionProposal
                    ? 'matches.results.correcting'
                    : 'matches.results.submitting'
                  : step === 0
                    ? 'matches.results.entry.continue'
                    : step === 1
                      ? 'matches.results.entry.reviewResult'
                      : correctionProposal
                        ? 'matches.results.entry.sendCorrection'
                        : 'matches.results.entry.send'
              )}
            </Button>
          )}
        </StickyActions>
      </form>
      <ResultPlayedSheet
        key={sheet.count}
        open={sheet.open}
        onClose={() => setSheet((current) => ({ ...current, open: false }))}
        value={record.played}
        onSave={record.setPlayed}
        timezone={event.timezone}
        refused={
          refusedPlayed
            ? {
                field: record.playedFailure === 'invalid_court' ? 'court' : 'time',
                message: refusedPlayed
              }
            : null
        }
        returnFocus={playedRow}
      />
    </Page>
  );
}
