/**
 * What the score step holds and what it sends. A valid final score is complete by itself; any other
 * score is either an unfinished set (the player says "We stopped here") or a mistake.
 */
import type { ResultSetRow } from './match-result-model';

export type ScorePosition = 0 | 1 | 2;

/** `stopped`: the match ended during this set. A change of the games undoes it. */
export type SetEntry = { team_a: number; team_b: number; stopped: boolean };

export type ScoreEntry = {
  sets: readonly [SetEntry, SetEntry, SetEntry];
  /** The switch at one set each: a third set was played. */
  thirdAfterSplit: boolean;
  /** The extra unfinished third set, added after two sets to the same pair. */
  thirdAfterDecided: boolean;
};

/** `range`: not a score a set can show here. `decided`: a finished third set after 2-0. */
export type SetError = 'range' | 'decided';

export type SetRowState = {
  position: ScorePosition;
  error: SetError | null;
  /** "We stopped here" is offered: an unfinished set with nothing played after it. */
  canStop: boolean;
  /** Recorded as unfinished. */
  stopped: boolean;
};

export type ThirdSetState =
  /** One set each: the switch adds or removes the set. */
  | 'switch'
  /** Two sets to none: a link adds an unfinished set, and the set has a link to remove it. */
  | 'extra'
  | null;

export type ScoreView = {
  /** The sets on screen, in play order. */
  rows: SetRowState[];
  third: ThirdSetState;
  /** What is sent. Only meaningful when no row has an error. */
  sets: ResultSetRow[];
  errors: SetRowState[];
};

type ScoreKind = 'final' | 'partial' | 'impossible';

/** 6-0 to 6-4, 7-5 and 7-6 end a set; 7-4 and the like are never a score. */
export function scoreKind(a: number, b: number): ScoreKind {
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  if ((high === 6 && low <= 4) || (high === 7 && (low === 5 || low === 6))) return 'final';
  return high > 6 ? 'impossible' : 'partial';
}

const emptySet: SetEntry = { team_a: 0, team_b: 0, stopped: false };

export const emptyScoreEntry: ScoreEntry = {
  sets: [emptySet, emptySet, emptySet],
  thirdAfterSplit: false,
  thirdAfterDecided: false
};

const hasGames = (set: SetEntry) => set.team_a > 0 || set.team_b > 0;
const winner = (set: SetEntry) =>
  scoreKind(set.team_a, set.team_b) === 'final'
    ? set.team_a > set.team_b
      ? 'team_a'
      : 'team_b'
    : null;

export function viewScore({ sets, thirdAfterSplit, thirdAfterDecided }: ScoreEntry): ScoreView {
  const [first, second] = sets;
  const positions: ScorePosition[] = first.stopped ? [0] : [0, 1];
  const winners = [winner(first), winner(second)];
  const finished = !first.stopped && !second.stopped && winners[0] !== null && winners[1] !== null;
  // While set 1 or 2 is being corrected, a third set that was switched on stays on screen.
  const stillOpen =
    thirdAfterSplit &&
    !first.stopped &&
    !second.stopped &&
    !finished &&
    hasGames(first) &&
    hasGames(second);
  const thirdState: ThirdSetState = finished
    ? winners[0] === winners[1]
      ? 'extra'
      : 'switch'
    : stillOpen
      ? 'switch'
      : null;
  if ((thirdState === 'switch' && thirdAfterSplit) || (thirdState === 'extra' && thirdAfterDecided))
    positions.push(2);

  const rows = positions.map((position): SetRowState => {
    const set = sets[position];
    const kind = scoreKind(set.team_a, set.team_b);
    const laterPlayed = positions.some((other) => other > position && hasGames(sets[other]));
    // 0-0 after the first set means the set was not played.
    const unplayed = position > 0 && !hasGames(set) && !set.stopped;
    // After two sets to none, a third set can only have been stopped.
    const extra = position === 2 && thirdState === 'extra';
    const stopped = !unplayed && kind === 'partial' && (set.stopped || extra);
    const error: SetError | null = unplayed
      ? null
      : extra && kind === 'final'
        ? 'decided'
        : kind === 'impossible' || (kind === 'partial' && !stopped)
          ? 'range'
          : null;
    return {
      position,
      error,
      canStop: error === 'range' && kind === 'partial' && !laterPlayed,
      stopped
    };
  });

  const sent = positions.filter(
    (position) => position === 0 || hasGames(sets[position]) || sets[position].stopped
  );
  return {
    rows,
    third: thirdState,
    sets: sent.map((position) => ({
      position: position + 1,
      team_a_games: sets[position].team_a,
      team_b_games: sets[position].team_b,
      completed: scoreKind(sets[position].team_a, sets[position].team_b) === 'final'
    })),
    errors: rows.filter((row) => row.error !== null)
  };
}

export function setGames(
  entry: ScoreEntry,
  position: ScorePosition,
  side: 'team_a' | 'team_b',
  games: number
): ScoreEntry {
  if (entry.sets[position][side] === games) return entry;
  return updateSet(entry, position, { [side]: games, stopped: false });
}

export function stopAt(entry: ScoreEntry, position: ScorePosition): ScoreEntry {
  return updateSet(entry, position, { stopped: true });
}

function updateSet(
  entry: ScoreEntry,
  position: ScorePosition,
  change: Partial<SetEntry>
): ScoreEntry {
  const sets: [SetEntry, SetEntry, SetEntry] = [...entry.sets];
  sets[position] = { ...sets[position], ...change };
  return { ...entry, sets };
}

/** The entry that shows a stored result, for a correction. */
export function scoreEntryFrom(sets: ResultSetRow[]): ScoreEntry {
  const entryAt = (index: number): SetEntry => {
    const set = sets[index];
    if (!set) return emptySet;
    return {
      team_a: set.team_a_games,
      team_b: set.team_b_games,
      // A stored 0-0 after the first set reads as not played, which is the same result.
      stopped: !set.completed && (index === 0 || set.team_a_games + set.team_b_games > 0)
    };
  };
  const entries: [SetEntry, SetEntry, SetEntry] = [entryAt(0), entryAt(1), entryAt(2)];
  const third = sets.length > 2;
  const decided = third && winner(entries[0]) === winner(entries[1]);
  return { sets: entries, thirdAfterSplit: third && !decided, thirdAfterDecided: decided };
}
