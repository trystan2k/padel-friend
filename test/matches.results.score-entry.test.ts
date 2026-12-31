import { describe, expect, it } from 'vitest';
import type { ResultSetRow } from '../src/features/matches/match-result-model';
import { validateMatchResultSets } from '../src/features/matches/match-result.validators';
import {
  emptyScoreEntry,
  scoreEntryFrom,
  setGames,
  stopAt,
  viewScore,
  type ScoreEntry,
  type ScorePosition
} from '../src/features/matches/result-score-entry';

type Games = [number, number];
const range = [0, 1, 2, 3, 4, 5, 6, 7];
const allScores: Games[] = range.flatMap((a) => range.map((b): Games => [a, b]));
const WIN_A: Games = [6, 4];
const WIN_B: Games = [4, 6];
const POSITIONS: ScorePosition[] = [0, 1, 2];

const row = (index: number, [a, b]: Games, completed: boolean): ResultSetRow => ({
  position: index + 1,
  team_a_games: a,
  team_b_games: b,
  completed
});

function accepted(sets: ResultSetRow[]) {
  try {
    validateMatchResultSets(sets);
    return true;
  } catch {
    return false;
  }
}

/** What a player does on the score step, set by set, using only the offered controls. */
function enter(scores: Games[], stop: boolean): ScoreEntry {
  let entry = emptyScoreEntry;
  for (const [index, [a, b]] of scores.entries()) {
    if (index === 2) entry = { ...entry, thirdAfterSplit: true, thirdAfterDecided: true };
    entry = setGames(entry, POSITIONS[index]!, 'team_a', a);
    entry = setGames(entry, POSITIONS[index]!, 'team_b', b);
  }
  const last = viewScore(entry).rows.find((item) => item.position === scores.length - 1);
  return stop && last?.canStop ? stopAt(entry, last.position) : entry;
}

/** The sets with 0-0 after the first one left out: it means "not played". */
const meaning = (sets: ResultSetRow[]) =>
  sets.filter((set, index) => index === 0 || set.team_a_games + set.team_b_games > 0);

const earlier: Games[][] = [[], [WIN_A], [WIN_A, WIN_B], [WIN_A, WIN_A], [WIN_B, WIN_B]];

describe('score entry against the validator', () => {
  it.each(earlier)(
    'enters every accepted score after %j and sends nothing the validator refuses',
    (...before) => {
      const finished = before.map((games, index) => row(index, games, true));
      const index = before.length;
      const expected: unknown[] = [];
      const actual: unknown[] = [];
      for (const games of allScores) {
        for (const completed of [true, false]) {
          const sets = [...finished, row(index, games, completed)];
          if (!accepted(sets)) continue;
          const view = viewScore(enter([...before, games], !completed));
          expected.push([games, [], meaning(sets), meaning(sets)]);
          actual.push([games, view.errors, view.sets, viewScore(scoreEntryFrom(sets)).sets]);
        }
        for (const stop of [false, true]) {
          const view = viewScore(enter([...before, games], stop));
          expected.push([games, true]);
          actual.push([games, view.errors.length > 0 || accepted(view.sets)]);
        }
      }
      expect(actual).toEqual(expected);
    }
  );

  it('refuses an unfinished set before a later set, and offers no way to stop there', () => {
    for (const games of allScores) {
      let entry = enter([games], false);
      entry = setGames(entry, 1, 'team_a', 6);
      const view = viewScore(entry);
      const first = view.rows[0]!;
      expect(first.canStop).toBe(false);
      expect(first.error === null).toBe(accepted([row(0, games, true)]));
    }
  });

  it('offers "We stopped here" for every possible unfinished score and no impossible one', () => {
    for (const games of allScores) {
      const [first] = viewScore(enter([games], false)).rows;
      expect([games, first!.canStop]).toEqual([games, accepted([row(0, games, false)])]);
    }
  });
});

describe('third set', () => {
  it('shows the switch at one set each and keeps the numbers while it is off', () => {
    let entry = enter([WIN_A, WIN_B, [7, 5]], false);
    expect(viewScore(entry).third).toBe('switch');
    expect(viewScore(entry).sets).toHaveLength(3);
    entry = { ...entry, thirdAfterSplit: false };
    expect(viewScore(entry).sets).toHaveLength(2);
    expect(entry.sets[2]).toMatchObject({ team_a: 7, team_b: 5 });
  });

  it('drops the third set once set 1 or 2 makes it impossible', () => {
    const entry = setGames(
      setGames(
        { ...enter([WIN_A, WIN_B, [7, 5]], false), thirdAfterDecided: false },
        1,
        'team_a',
        6
      ),
      1,
      'team_b',
      3
    );
    expect(viewScore(entry)).toMatchObject({ third: 'extra', errors: [] });
    expect(viewScore(entry).sets).toHaveLength(2);
  });

  it('keeps a switched-on third set on screen while an earlier set is being corrected', () => {
    const entry = setGames(enter([WIN_A, WIN_B, [7, 5]], false), 0, 'team_b', 5);
    const view = viewScore(entry);
    expect(view.rows.map((item) => [item.position, item.error])).toEqual([
      [0, 'range'],
      [1, null],
      [2, null]
    ]);
    expect(view.rows[0]!.canStop).toBe(false);
  });

  it('keeps an unfinished third set after two sets to none, and refuses a finished one', () => {
    const unfinished = viewScore(enter([WIN_A, WIN_A, [2, 1]], false));
    expect(unfinished.errors).toEqual([]);
    expect(unfinished.rows[2]).toMatchObject({ stopped: true, canStop: false });
    expect(viewScore(enter([WIN_A, WIN_A, [6, 3]], false)).errors).toMatchObject([
      { position: 2, error: 'decided' }
    ]);
  });

  it('undoes "We stopped here" when the games change, and hides the sets after it', () => {
    const stopped = stopAt(enter([[2, 3]], false), 0);
    expect(viewScore(stopped).rows).toHaveLength(1);
    const changed = setGames(stopped, 0, 'team_a', 3);
    expect(viewScore(changed).rows).toHaveLength(2);
    expect(viewScore(changed).errors).toHaveLength(1);
  });
});
