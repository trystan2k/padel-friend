import { useEffect, useRef, useState } from 'react';
import { useUpdateGuard } from '../pwa/update-guard';
import type { MatchEventDetail } from './match-contracts';
import { resultPlayedOffsets } from './match-result-form';
import type {
  MatchResultResponse,
  ResultCommandReceipt,
  ResultCommandResponse,
  ResultProposal,
  ResultSubmission
} from './match-result-model';
import {
  correctMatchEventResult,
  previewMatchResultLevel,
  submitMatchEventResult
} from './match-result.functions';
import type { ResultLevelEstimate } from './result-level-estimate';
import { resultOutcome, type ResultPeople } from './result-rules';
import {
  emptyScoreEntry,
  scoreEntryFrom,
  setGames,
  stopAt,
  viewScore,
  type ScoreEntry,
  type ScorePosition
} from './result-score-entry';

export type RecordFailure =
  | Exclude<MatchResultResponse<ResultSubmission>, { status: 'ok' }>
  | Exclude<ResultCommandResponse<ResultCommandReceipt>, { status: 'ok' }>;

export type PlayedFacts = { date: string; time: string; offset: string; court: string };

export type RecordPlayer = {
  user_id: string;
  display_name: string | null;
  is_provisional?: boolean;
};

export type RecordCommands = {
  onSubmit?: (
    options: Parameters<typeof submitMatchEventResult>[0]
  ) => Promise<MatchResultResponse<ResultSubmission>>;
  onCorrect?: (
    options: Parameters<typeof correctMatchEventResult>[0]
  ) => Promise<ResultCommandResponse<ResultCommandReceipt>>;
  onPreview?: (
    options: Parameters<typeof previewMatchResultLevel>[0]
  ) => Promise<MatchResultResponse<ResultLevelEstimate>>;
  /** The result was stored: the page goes to the match. */
  onSent?: () => void | Promise<void>;
};

/** Where focus goes after the next render: the step heading, a set, or the time and court row. */
export type FocusTarget = 'heading' | 'played' | ScorePosition;

const BLOCKING_CODES = [
  'group_players',
  'invalid_group',
  'idempotency_conflict',
  'cancelled',
  'forbidden'
];
const TEAM_CODES = ['invalid_teams', 'duplicate_player', 'group_players'];
/** Refusals that the time or the court can fix. */
const PLAYED_CODES = [
  'invalid_played_at',
  'future_played_at',
  'invalid_court',
  'ranked_membership',
  'ranked_out_of_period'
];

/** A refused set, counted from 1, as its place on screen. */
const positionOf = (setIndex: number): ScorePosition =>
  setIndex <= 1 ? 0 : setIndex === 2 ? 1 : 2;

/** The time played as the server takes it, or null while it is missing or not a real time. */
function playedLocal({ date, time, offset }: PlayedFacts, timezone: string) {
  const offsets = resultPlayedOffsets(date, time, timezone);
  const selected =
    offsets.length === 1
      ? offsets[0]
      : offset !== '' && offsets.includes(Number(offset))
        ? Number(offset)
        : undefined;
  return selected === undefined
    ? null
    : { local: `${date} ${time.length === 5 ? `${time}:00` : time}`, offset_seconds: selected };
}

export function useRecordResult({
  event,
  group,
  players,
  callerId,
  correctionProposal,
  onSubmit = submitMatchEventResult,
  onCorrect = correctMatchEventResult,
  onPreview = previewMatchResultLevel,
  onSent
}: RecordCommands & {
  event: MatchEventDetail;
  group: number;
  players: RecordPlayer[];
  callerId: string | null;
  correctionProposal?: ResultProposal;
}) {
  const [step, setStep] = useState(0);
  const [focus, setFocus] = useState<{ target: FocusTarget } | null>(null);
  const [order, setOrder] = useState(() =>
    correctionProposal
      ? [...correctionProposal.teams.team_a, ...correctionProposal.teams.team_b].map(
          (player) => player.user_id
        )
      : players.map((player) => player.user_id)
  );
  const [entry, setEntry] = useState<ScoreEntry>(() =>
    correctionProposal ? scoreEntryFrom(correctionProposal.sets) : emptyScoreEntry
  );
  // Sets the player has left, and whether "Review result" was pressed: no error shows before.
  const [touched, setTouched] = useState<ScorePosition[]>([]);
  const [attempted, setAttempted] = useState(false);
  const [played, setPlayed] = useState<PlayedFacts>(() => ({
    date: correctionProposal?.played_at_local.slice(0, 10) ?? '',
    time: correctionProposal?.played_at_local.slice(11, 16) ?? '',
    offset: correctionProposal ? String(correctionProposal.played_at_offset_seconds) : '',
    court: correctionProposal?.court_label ?? ''
  }));
  const [failure, setFailure] = useState<RecordFailure | null>(null);
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState<ResultSubmission | null>(null);
  const [correctionSuccess, setCorrectionSuccess] = useState<ResultCommandReceipt | null>(null);
  const [online, setOnline] = useState(true);
  const [estimate, setEstimate] = useState<{ key: string; value: ResultLevelEstimate } | null>(
    null
  );
  const inFlight = useRef(false);
  const attempt = useRef<{ payload: string; id: string } | null>(null);

  const hasEntries =
    step > 0 ||
    entry.sets.some((set) => set.team_a > 0 || set.team_b > 0 || set.stopped) ||
    played.date !== '' ||
    played.time !== '' ||
    played.court !== '';
  // A pending submission or an unsaved score form defers any service-worker update reload.
  useUpdateGuard(!success && !correctionSuccess && (pending || hasEntries));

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

  const score = viewScore(entry);
  const teams = {
    team_a: [order[0] ?? '', order[1] ?? ''] as [string, string],
    team_b: [order[2] ?? '', order[3] ?? ''] as [string, string]
  };
  const byId = (id: string): RecordPlayer =>
    players.find((player) => player.user_id === id) ?? { user_id: id, display_name: null };
  const people = {
    team_a: [byId(teams.team_a[0]), byId(teams.team_a[1])] as [RecordPlayer, RecordPlayer],
    team_b: [byId(teams.team_b[0]), byId(teams.team_b[1])] as [RecordPlayer, RecordPlayer]
  } satisfies ResultPeople;
  const instant = playedLocal(played, event.timezone);
  const facts = {
    event_id: event.event_id,
    teams,
    sets: score.sets,
    played_local: instant,
    court_label: played.court.trim() || null
  };
  const blocked =
    failure?.status === 'conflict' ||
    (failure?.status === 'error' && BLOCKING_CODES.includes(failure.code));
  const playedFailure =
    failure?.status === 'error' && PLAYED_CODES.includes(failure.code) ? failure.code : null;
  const failedSet =
    failure?.status === 'error' && failure.detail?.set_index != null
      ? positionOf(failure.detail.set_index)
      : null;

  // Only a win of the viewer's own match can show a number.
  const outcome =
    score.errors.length === 0 ? resultOutcome(people, score.sets, callerId) : undefined;
  const estimateKey =
    step === 2 &&
    instant &&
    event.event_type === 'competitive' &&
    outcome?.code === 'win' &&
    outcome.viewer !== null
      ? JSON.stringify({ ...facts, group_number: group })
      : null;
  useEffect(() => {
    if (!estimateKey) return undefined;
    let current = true;
    void onPreview({ data: JSON.parse(estimateKey) as unknown })
      .then((result) => {
        if (current && result.status === 'ok')
          setEstimate({ key: estimateKey, value: result.value });
      })
      // Without an estimate the row simply has no number.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [estimateKey, onPreview]);

  function move(next: number) {
    setStep(next);
    setFailure(null);
    setFocus({ target: 'heading' });
  }

  function showFailure(error: RecordFailure) {
    setFailure(error);
    if (error.status === 'error') {
      if (error.detail?.set_index != null) {
        setStep(1);
        setFocus({ target: positionOf(error.detail.set_index) });
        return;
      }
      if (TEAM_CODES.includes(error.code)) {
        setStep(0);
        setFocus({ target: 'heading' });
        return;
      }
      if (PLAYED_CODES.includes(error.code)) {
        setFocus({ target: 'played' });
        return;
      }
    }
    setFocus({ target: 'heading' });
  }

  function reviewScore() {
    const [first] = score.errors;
    if (!first) return move(2);
    setAttempted(true);
    setFocus({ target: first.position });
  }

  /** Returns false when the time is still needed, so the page can ask for it. */
  async function send() {
    if (inFlight.current || blocked || success || correctionSuccess) return true;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOnline(false);
      setFailure(null);
      return true;
    }
    if (!instant) return false;
    const resultFacts = { ...facts, played_local: instant };
    const submissionFacts = { ...resultFacts, group_number: group };
    const correctionFacts = correctionProposal
      ? {
          ...resultFacts,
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
      const data = { request_id: attempt.current.id };
      if (correctionFacts) {
        const result = await onCorrect({ data: { ...correctionFacts, ...data } });
        if (result.status !== 'ok') {
          showFailure(result);
          return true;
        }
        setCorrectionSuccess(result.value);
      } else {
        const result = await onSubmit({ data: { ...submissionFacts, ...data } });
        if (result.status !== 'ok') {
          showFailure(result);
          return true;
        }
        setSuccess(result.value);
      }
      try {
        await onSent?.();
      } catch {
        // The result is stored; the receipt stays when navigation fails.
      }
    } catch {
      showFailure({ status: 'error', code: 'unavailable' });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
    return true;
  }

  return {
    step,
    move,
    focus,
    order,
    setOrder: (next: string[]) => {
      setOrder(next);
      setFailure(null);
    },
    people,
    entry,
    score,
    touched,
    attempted,
    failedSet,
    changeGames: (position: ScorePosition, side: 'team_a' | 'team_b', games: number) => {
      // The fields report a value again on blur; only a real change clears a refusal.
      if (entry.sets[position][side] === games) return;
      setEntry((current) => setGames(current, position, side, games));
      setFailure(null);
    },
    stopAt: (position: ScorePosition) => {
      setEntry((current) => stopAt(current, position));
      setFailure(null);
    },
    setThird: (key: 'thirdAfterSplit' | 'thirdAfterDecided', value: boolean) => {
      setEntry((current) => ({ ...current, [key]: value }));
      setFailure(null);
    },
    touch: (position: ScorePosition) =>
      setTouched((current) => (current.includes(position) ? current : [...current, position])),
    reviewScore,
    played,
    setPlayed: (next: PlayedFacts) => {
      setPlayed(next);
      setFailure(null);
    },
    instant,
    playedFailure,
    estimate: estimate && estimate.key === estimateKey ? estimate.value : null,
    failure,
    blocked,
    pending,
    online,
    success,
    correctionSuccess,
    send
  };
}

export type RecordResult = ReturnType<typeof useRecordResult>;
