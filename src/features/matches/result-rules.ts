/**
 * The one place that works out what a result says: who won, what it changes, who can answer and
 * until when. Codes and values only; the components translate them. Every "now" is the server's
 * `as_of` (or the clock that starts from it), so server render and hydration agree.
 */
import type { MatchCompetitionStatus, MatchEventDetail } from './match-contracts';
import type { ResultAmendment } from './result-amendment-model';
import type { ResultDisputeResolution } from './result-dispute-model';
import type { ResultLevelEstimate } from './result-level-estimate';
import type {
  ResultProposal,
  ResultRejectionReason,
  ResultSetRow,
  ResultTeams
} from './match-result-model';
import { classifyMatchResultSets } from './match-result.validators';

export type ResultSide = keyof ResultTeams;

export type ResultPerson = { user_id: string; display_name: string | null };

export type ResultPeople = Record<ResultSide, readonly ResultPerson[]>;

const HOUR_MS = 3_600_000;
export const REVIEW_HOURS = 48;

const otherSide = (side: ResultSide): ResultSide => (side === 'team_a' ? 'team_b' : 'team_a');

/** First name, or null so the caller writes its fallback instead of an empty or "null" name. */
export function shortName(name: string | null): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}

export function viewerSide(teams: ResultPeople, callerId: string | null): ResultSide | null {
  return (
    (['team_a', 'team_b'] as const).find((side) =>
      teams[side].some((player) => player.user_id === callerId)
    ) ?? null
  );
}

/** The games with the viewer's pair first; pair A first for a viewer who did not play. */
export function setsFromSide(sets: ResultSetRow[], side: ResultSide | null) {
  return sets.map((set) => ({
    position: set.position,
    first: side === 'team_b' ? set.team_b_games : set.team_a_games,
    second: side === 'team_b' ? set.team_a_games : set.team_b_games,
    completed: set.completed
  }));
}

/** Finished sets won by each pair. */
export function resultSetWins(sets: ResultSetRow[]) {
  return {
    team_a: sets.filter((set) => set.completed && set.team_a_games > set.team_b_games).length,
    team_b: sets.filter((set) => set.completed && set.team_b_games > set.team_a_games).length
  };
}

export type ResultOutcome =
  | {
      code: 'win';
      winner: ResultSide;
      winnerSets: number;
      loserSets: number;
      /** Null when the viewer did not play. */
      viewer: 'won' | 'lost' | null;
      /** First names of the winning pair, without the viewer: one name after "You and". */
      winners: (string | null)[];
    }
  /** One finished set each. `thirdSet`: an unfinished third set was also played. */
  | { code: 'draw'; thirdSet: boolean }
  /** Fewer than two finished sets: changes nothing. */
  | { code: 'incomplete'; finishedSets: number };

export function resultOutcome(
  teams: ResultPeople,
  sets: ResultSetRow[],
  callerId: string | null
): ResultOutcome {
  const classification = classifyMatchResultSets(sets);
  const wins = resultSetWins(sets);
  if (classification === 'incomplete')
    return { code: 'incomplete', finishedSets: wins.team_a + wins.team_b };
  if (classification === 'draw') return { code: 'draw', thirdSet: sets.length > 2 };
  const side = viewerSide(teams, callerId);
  return {
    code: 'win',
    winner: classification,
    winnerSets: wins[classification],
    loserSets: wins[otherSide(classification)],
    viewer: side === null ? null : side === classification ? 'won' : 'lost',
    winners: teams[classification]
      .filter((player) => player.user_id !== callerId)
      .map((player) => shortName(player.display_name))
  };
}

export type ResultLeagueRow =
  | { code: 'win' | 'loss' | 'draw' | 'unchanged'; league: string }
  /** Friendlies: the match history, not a league. */
  | { code: 'history' };

export type ResultLevelRow =
  /** From the estimate, rounded to the two shown decimals. */
  | { code: 'up' | 'down' | 'same'; delta: number }
  | { code: 'updates' | 'draw' | 'players' | 'unchanged' | 'friendly' };

export type ResultMeaningCodes = {
  outcome: ResultOutcome;
  /** Whether the viewer is one of the four: the league and level texts name pairs otherwise. */
  played: boolean;
  /** Null when there is nothing to say: unranked, or a league whose name the viewer cannot see. */
  league: ResultLeagueRow | null;
  level: ResultLevelRow;
};

export function resultMeaning({
  match,
  teams,
  sets,
  callerId,
  estimate = null
}: {
  match: Pick<MatchEventDetail, 'event_type' | 'league_name'> & {
    competition_status: MatchCompetitionStatus | null;
  };
  teams: ResultPeople;
  sets: ResultSetRow[];
  callerId: string | null;
  estimate?: ResultLevelEstimate | null;
}): ResultMeaningCodes {
  const outcome = resultOutcome(teams, sets, callerId);
  const played = viewerSide(teams, callerId) !== null;
  if (match.event_type === 'friendly')
    return {
      outcome,
      played,
      league: { code: 'history' },
      level: { code: outcome.code === 'incomplete' ? 'unchanged' : 'friendly' }
    };
  const league = match.competition_status === 'ranked' ? match.league_name?.trim() || null : null;
  const code =
    outcome.code === 'incomplete'
      ? 'unchanged'
      : outcome.code === 'draw'
        ? 'draw'
        : outcome.viewer === 'lost'
          ? 'loss'
          : 'win';
  return {
    outcome,
    played,
    league: league === null ? null : { code, league },
    level: levelRow(outcome, played, estimate)
  };
}

function levelRow(
  outcome: ResultOutcome,
  played: boolean,
  estimate: ResultLevelEstimate | null
): ResultLevelRow {
  if (outcome.code === 'incomplete') return { code: 'unchanged' };
  if (!played) return { code: 'players' };
  if (outcome.code === 'draw') return { code: 'draw' };
  if (estimate?.status !== 'estimated') return { code: 'updates' };
  return levelChange(estimate.delta);
}

/** A level change rounded to the two shown decimals, so the direction matches the number. */
export function levelChange(value: number) {
  const delta = Math.round(value * 100) / 100 || 0;
  return { code: delta > 0 ? 'up' : delta < 0 ? 'down' : 'same', delta } as const;
}

/** What a pending result can still change, or null when it changes no level. */
export function pendingStakes(
  match: Pick<MatchEventDetail, 'event_type'> & {
    competition_status: MatchCompetitionStatus | null;
  },
  sets: ResultSetRow[]
): 'level_league' | 'level' | null {
  if (match.event_type === 'friendly' || classifyMatchResultSets(sets) === 'incomplete')
    return null;
  return match.competition_status === 'ranked' ? 'level_league' : 'level';
}

export type ResultView =
  /** The viewer's yes is wanted. */
  | 'check'
  /** The viewer already said yes; the result waits for the other pair. */
  | 'answered'
  /** The viewer may only dispute, as the sender's partner. */
  | 'dispute_only'
  /** The sender, or their partner, with nothing to answer. */
  | 'sender_side'
  /** Neither sent it nor played. */
  | 'onlooker';

/** Which screen a result that still waits shows. The server's permissions come first. */
export function resultView(
  proposal: Pick<
    ResultProposal,
    'teams' | 'submitted_by' | 'can_approve' | 'can_reject' | 'caller_decision'
  >,
  callerId: string | null
): ResultView {
  if (proposal.can_approve) return 'check';
  if (proposal.caller_decision === 'approve') return 'answered';
  if (proposal.can_reject) return 'dispute_only';
  if (callerId === null) return 'onlooker';
  if (proposal.submitted_by === callerId) return 'sender_side';
  const side = viewerSide(proposal.teams, callerId);
  return side !== null && side === viewerSide(proposal.teams, proposal.submitted_by)
    ? 'sender_side'
    : 'onlooker';
}

/** When the viewer said yes to this version; before the next read, null. */
export function approvedAt(
  proposal: Pick<ResultProposal, 'version_timeline' | 'version'>,
  callerId: string | null
): string | null {
  return (
    proposal.version_timeline
      .find((entry) => entry.version === proposal.version)
      ?.decisions.find(
        (decision) => decision.decision === 'approve' && decision.reviewer_id === callerId
      )?.decided_at ?? null
  );
}

export type ResultAnswerRule =
  /** One yes from the viewer or their partner. */
  | { code: 'pair'; partner: string | null }
  /** The sender did not play: both pairs must say yes. */
  | { code: 'each_pair' }
  /** The other pair already said yes. */
  | { code: 'yours' };

/** The helper under "Approve". Null whenever the server does not let the viewer approve. */
export function whoCanAnswer(
  proposal: Pick<
    ResultProposal,
    | 'teams'
    | 'can_approve'
    | 'required_team_coverage_count'
    | 'received_team_coverage_count'
    | 'team_a_approval_count'
    | 'team_b_approval_count'
  >,
  callerId: string | null
): ResultAnswerRule | null {
  const side = viewerSide(proposal.teams, callerId);
  if (!proposal.can_approve || side === null) return null;
  const otherPairSaidYes = proposal[`${otherSide(side)}_approval_count`] > 0;
  if (proposal.required_team_coverage_count === 2) {
    if (proposal.received_team_coverage_count === 0) return { code: 'each_pair' };
    if (otherPairSaidYes) return { code: 'yours' };
  }
  const partner = proposal.teams[side].find((player) => player.user_id !== callerId);
  return { code: 'pair', partner: shortName(partner?.display_name ?? null) };
}

export type ReviewClock = {
  /** Rounded up: the last minute still reads as one hour. */
  hoursLeft: number;
  /** Whole hours since the result was sent, 0 to 48. */
  hoursPassed: number;
  elapsed: boolean;
  lastDay: boolean;
};

export function reviewClock({
  submittedAt,
  deadlineAt,
  now
}: {
  submittedAt: string;
  deadlineAt: string;
  now: number;
}): ReviewClock {
  const left = Date.parse(deadlineAt) - now;
  const hoursLeft = Math.max(0, Math.ceil(left / HOUR_MS));
  return {
    hoursLeft,
    hoursPassed: Math.min(
      REVIEW_HOURS,
      Math.max(0, Math.floor((now - Date.parse(submittedAt)) / HOUR_MS))
    ),
    elapsed: left <= 0,
    lastDay: left > 0 && hoursLeft <= 24
  };
}

export type ResultPhase =
  | 'pending'
  | 'confirming'
  | 'ranked_blocked'
  | 'disputed'
  | 'voided'
  | 'confirmed';

/**
 * `voided` comes from the decisions: a voided first result keeps the status `disputed`. A voided
 * correction counts once it is applied; until then the confirmed result stays official.
 */
export function resultPhase(
  proposal: Pick<
    ResultProposal,
    'proposal_id' | 'version' | 'status' | 'ranked_blocked' | 'review_deadline_at'
  >,
  {
    now,
    resolutions = [],
    amendments = []
  }: {
    now: number;
    resolutions?: readonly Pick<
      ResultDisputeResolution,
      'decision' | 'resolution_kind' | 'proposal_id' | 'candidate_version'
    >[];
    amendments?: readonly (Pick<ResultAmendment, 'proposal_id' | 'lifecycle'> & {
      resolution: Pick<ResultDisputeResolution, 'decision'> | null;
    })[];
  }
): ResultPhase {
  const voided =
    resolutions.some(
      (item) =>
        item.decision === 'void' &&
        item.resolution_kind === 'first_confirmation' &&
        item.proposal_id === proposal.proposal_id &&
        item.candidate_version === proposal.version
    ) ||
    amendments.some(
      (item) =>
        item.proposal_id === proposal.proposal_id &&
        item.lifecycle === 'applied' &&
        item.resolution?.decision === 'void'
    );
  if (voided) return 'voided';
  if (proposal.status !== 'pending') return proposal.status;
  if (proposal.ranked_blocked) return 'ranked_blocked';
  return now >= Date.parse(proposal.review_deadline_at) ? 'confirming' : 'pending';
}

/**
 * Who asked for or sent a correction. The reads name the players and the organizer; anybody else
 * who may act on a result is a community admin, so `admin` stands for them.
 */
export function correctionActorName(
  userId: string,
  players: ReadonlyMap<string, { display_name: string | null }>,
  match: { creator_id: string | null; creator_name: string | null },
  admin: string
): string | null {
  const player = players.get(userId);
  if (player) return player.display_name;
  return (userId === match.creator_id && match.creator_name) || admin;
}

/**
 * The voided result at a report address, from what the match page has read. The server serves no
 * report for it. The proposals reach fewer readers than the report did (the organizer, community
 * admins and accepted players), so showing it from them widens no access; others get the
 * unavailable page.
 */
export function findVoidedResult<P extends Parameters<typeof resultPhase>[0]>(
  {
    event,
    proposals,
    corrections
  }: {
    event: { as_of: string } | null;
    proposals: readonly P[];
    corrections: Pick<Parameters<typeof resultPhase>[1], 'resolutions' | 'amendments'>;
  },
  proposalId: string
): P | undefined {
  if (!event) return undefined;
  return proposals.find(
    (proposal) =>
      proposal.proposal_id === proposalId &&
      resultPhase(proposal, {
        now: Date.parse(event.as_of),
        resolutions: corrections.resolutions,
        amendments: corrections.amendments
      }) === 'voided'
  );
}

/**
 * "Mon 30 Sep, 12:05" in the match's zone; `short` leaves the date out ("Mon 12:05") and `dateOnly`
 * the time ("Mon 30 Sep").
 */
export function formatResultMoment(
  instant: string,
  language: string,
  timeZone: string,
  { short = false, dateOnly = false }: { short?: boolean; dateOnly?: boolean } = {}
): string {
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    weekday: 'short',
    ...(!short && { day: 'numeric', month: 'short' }),
    ...(!dateOnly && { hour: '2-digit', minute: '2-digit' }),
    timeZone
  }).format(new Date(instant));
}

/** `SCORE_INCORRECT` → `scoreIncorrect`, the key of a reason in the copy. */
export function disputeReasonKey(reason: ResultRejectionReason): string {
  return reason.toLowerCase().replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
}

/** "6–4, 4–6", with the given side's games first. */
export function scoreText(sets: ResultSetRow[], side: ResultSide | null): string {
  return setsFromSide(sets, side)
    .map((set) => `${set.first}–${set.second}`)
    .join(', ');
}

/** Free text as one line: the commands refuse control characters. */
export function singleLine(text: string): string {
  return text.replace(/\p{Cc}+/gu, ' ').trim();
}
