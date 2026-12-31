/**
 * What a correction changes against the official result, as codes and values. Games are read from
 * the viewer's side on both results, so a viewer who changes pairs still reads their own games
 * first. It never says what a level will be: a correction can recalculate later matches too.
 */
import type { ResultSetRow } from './match-result-model';
import { classifyMatchResultSets } from './match-result.validators';
import type { ResultSide } from './result-rules';

export type ComparedResult = {
  teams: Record<ResultSide, readonly string[]>;
  sets: ResultSetRow[];
  playedAtUtc: string;
  courtLabel: string | null;
};

export type ComparedGames = { first: number; second: number; completed: boolean };

export type ViewerResult = 'win' | 'loss' | 'draw' | 'incomplete';

export type SetChange = { position: number } & (
  | { kind: 'added' | 'changed'; games: ComparedGames }
  | { kind: 'removed' }
);

export type OutcomeChange =
  /** The viewer is in both results. Equal values: the outcome stays. */
  | { code: 'viewer'; from: ViewerResult; to: ViewerResult }
  /** Said by name, for a viewer who did not play, or is added or removed. */
  | { code: 'pairs'; to: 'win'; winners: string[]; same: boolean }
  | { code: 'pairs'; to: 'draw' | 'incomplete'; same: boolean };

export type PlayerChange =
  | { code: 'replaced'; player: string; instead: string }
  | { code: 'pairs'; player: string; partner: string; before: string };

export type ResultComparison = {
  sets: SetChange[];
  /** The official games and result, from the viewer's side. */
  before: { games: ComparedGames[]; result: ViewerResult | null };
  outcome: OutcomeChange;
  /** True when levels and the league can read differently: the outcome or who played with whom. */
  ratingAffected: boolean;
  players: PlayerChange[];
  time: { from: string; to: string } | null;
  court: { from: string | null; to: string | null } | null;
};

const SIDES = ['team_a', 'team_b'] as const;
const other = (side: ResultSide): ResultSide => (side === 'team_a' ? 'team_b' : 'team_a');

const sideOf = (result: ComparedResult, id: string | null) =>
  SIDES.find((side) => id !== null && result.teams[side].includes(id)) ?? null;

/** The side of `result` that shares more players with `players`. */
function closestSide(result: ComparedResult, players: readonly string[]): ResultSide {
  const shared = (side: ResultSide) =>
    result.teams[side].filter((id) => players.includes(id)).length;
  return shared('team_b') > shared('team_a') ? 'team_b' : 'team_a';
}

const games = (set: ResultSetRow, first: ResultSide): ComparedGames => ({
  first: first === 'team_a' ? set.team_a_games : set.team_b_games,
  second: first === 'team_a' ? set.team_b_games : set.team_a_games,
  completed: set.completed
});

const resultFor = (sets: ResultSetRow[], side: ResultSide): ViewerResult => {
  const classification = classifyMatchResultSets(sets);
  if (classification === 'draw' || classification === 'incomplete') return classification;
  return classification === side ? 'win' : 'loss';
};

const samePlayers = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

export function compareResults(
  official: ComparedResult,
  candidate: ComparedResult,
  viewerId: string | null
): ResultComparison {
  const officialViewer = sideOf(official, viewerId);
  const candidateViewer = sideOf(candidate, viewerId);
  // The side read first: the viewer's, else the one closest to the other result's first side.
  const officialFirst =
    officialViewer ??
    (candidateViewer ? closestSide(official, candidate.teams[candidateViewer]) : 'team_a');
  const candidateFirst = candidateViewer ?? closestSide(candidate, official.teams[officialFirst]);

  const sets: SetChange[] = [];
  for (const position of [1, 2, 3]) {
    const from = official.sets.find((set) => set.position === position);
    const to = candidate.sets.find((set) => set.position === position);
    if (!to) {
      if (from) sets.push({ position, kind: 'removed' });
      continue;
    }
    const next = games(to, candidateFirst);
    if (!from) {
      sets.push({ position, kind: 'added', games: next });
      continue;
    }
    const previous = games(from, officialFirst);
    if (
      previous.first !== next.first ||
      previous.second !== next.second ||
      previous.completed !== next.completed
    )
      sets.push({ position, kind: 'changed', games: next });
  }

  const officialClass = classifyMatchResultSets(official.sets);
  const candidateClass = classifyMatchResultSets(candidate.sets);
  const winnersOf = (result: ComparedResult, classification: typeof officialClass) =>
    classification === 'team_a' || classification === 'team_b'
      ? [...result.teams[classification]]
      : null;
  const officialWinners = winnersOf(official, officialClass);
  const candidateWinners = winnersOf(candidate, candidateClass);
  const sameOutcome =
    officialWinners && candidateWinners
      ? samePlayers(officialWinners, candidateWinners)
      : officialClass === candidateClass;
  const played = officialViewer !== null && candidateViewer !== null;
  const outcome: OutcomeChange = played
    ? {
        code: 'viewer',
        from: resultFor(official.sets, officialViewer),
        to: resultFor(candidate.sets, candidateViewer)
      }
    : candidateWinners
      ? { code: 'pairs', to: 'win', winners: candidateWinners, same: sameOutcome }
      : {
          code: 'pairs',
          to: candidateClass === 'draw' ? 'draw' : 'incomplete',
          same: sameOutcome
        };

  const players = playerChanges(official, candidate, viewerId, officialFirst);
  const fromCourt = official.courtLabel?.trim() || null;
  const toCourt = candidate.courtLabel?.trim() || null;
  return {
    sets,
    before: {
      games: official.sets.map((set) => games(set, officialFirst)),
      result: officialViewer ? resultFor(official.sets, officialViewer) : null
    },
    outcome,
    ratingAffected:
      players.length > 0 ||
      (outcome.code === 'viewer' ? outcome.from !== outcome.to : !outcome.same),
    players,
    time:
      Date.parse(official.playedAtUtc) === Date.parse(candidate.playedAtUtc)
        ? null
        : { from: official.playedAtUtc, to: candidate.playedAtUtc },
    court: fromCourt === toCourt ? null : { from: fromCourt, to: toCourt }
  };
}

/** Who joined or left, then whose partner changed among the four who now play. */
function playerChanges(
  official: ComparedResult,
  candidate: ComparedResult,
  viewerId: string | null,
  officialFirst: ResultSide
): PlayerChange[] {
  const before = [...official.teams.team_a, ...official.teams.team_b];
  const after = [...candidate.teams.team_a, ...candidate.teams.team_b];
  const left = before.filter((id) => !after.includes(id));
  const joined = after.filter((id) => !before.includes(id));
  const changes: PlayerChange[] = joined.map((player, index) => ({
    code: 'replaced',
    player,
    instead: left[index]!
  }));
  // The official pairs with each newcomer in the place of who left.
  const substituted = (id: string) => (left.includes(id) ? joined[left.indexOf(id)]! : id);
  const pairs = SIDES.map((side) => official.teams[side].map(substituted));
  const kept = SIDES.every((side) =>
    pairs.some((pair) => samePlayers(pair, candidate.teams[side]))
  );
  if (kept) return changes;
  const subject =
    viewerId !== null && after.includes(viewerId) && before.includes(viewerId)
      ? viewerId
      : [...official.teams[officialFirst], ...official.teams[other(officialFirst)]].find((id) =>
          after.includes(id)
        );
  if (!subject) return changes;
  const partnerIn = (teams: ComparedResult['teams']) => {
    const side = SIDES.find((key) => teams[key].includes(subject))!;
    return teams[side].find((id) => id !== subject)!;
  };
  return [
    ...changes,
    {
      code: 'pairs',
      player: subject,
      partner: partnerIn(candidate.teams),
      before: partnerIn(official.teams)
    }
  ];
}
