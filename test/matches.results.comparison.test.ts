import { describe, expect, it } from 'vitest';
import { compareResults, type ComparedResult } from '../src/features/matches/result-comparison';

const set = (position: number, a: number, b: number, completed = true) => ({
  position,
  team_a_games: a,
  team_b_games: b,
  completed
});

const official: ComparedResult = {
  teams: { team_a: ['you', 'carlos'], team_b: ['pedro', 'ana'] },
  sets: [set(1, 6, 4), set(2, 4, 6)],
  playedAtUtc: '2026-09-24T10:30:00Z',
  courtLabel: 'Court 1'
};

const compare = (candidate: Partial<ComparedResult>, viewer: string | null = 'you') =>
  compareResults(official, { ...official, ...candidate }, viewer);

describe('correction comparison', () => {
  it('names an added set and turns a draw into the viewer’s win', () => {
    const result = compare({ sets: [...official.sets, set(3, 6, 3)] });
    expect(result.sets).toEqual([
      { position: 3, kind: 'added', games: { first: 6, second: 3, completed: true } }
    ]);
    expect(result.before.result).toBe('draw');
    expect(result.outcome).toEqual({ code: 'viewer', from: 'draw', to: 'win' });
    expect(result.ratingAffected).toBe(true);
    expect(result).toMatchObject({ players: [], time: null, court: null });
  });

  it('reads the games from the side of a viewer in the second pair', () => {
    const result = compare({ sets: [...official.sets, set(3, 6, 3)] }, 'pedro');
    expect(result.sets).toEqual([
      { position: 3, kind: 'added', games: { first: 3, second: 6, completed: true } }
    ]);
    expect(result.before.games.map((games) => [games.first, games.second])).toEqual([
      [4, 6],
      [6, 4]
    ]);
    expect(result.outcome).toEqual({ code: 'viewer', from: 'draw', to: 'loss' });
  });

  it('names a removed and a changed set, a finished state included', () => {
    const three = { ...official, sets: [...official.sets, set(3, 6, 3)] };
    const result = compareResults(
      three,
      { ...three, sets: [set(1, 6, 4), set(2, 4, 2, false)] },
      'you'
    );
    expect(result.sets).toEqual([
      { position: 2, kind: 'changed', games: { first: 4, second: 2, completed: false } },
      { position: 3, kind: 'removed' }
    ]);
    expect(result.outcome).toEqual({ code: 'viewer', from: 'win', to: 'incomplete' });
  });

  it('keeps the outcome when only the court changes, and notes a missing court', () => {
    const result = compare({ courtLabel: null });
    expect(result.court).toEqual({ from: 'Court 1', to: null });
    expect(result.sets).toEqual([]);
    expect(result.outcome).toEqual({ code: 'viewer', from: 'draw', to: 'draw' });
    expect(result.ratingAffected).toBe(false);
  });

  it('compares times as instants', () => {
    expect(compare({ playedAtUtc: '2026-09-24T12:30:00+02:00' }).time).toBeNull();
    expect(compare({ playedAtUtc: '2026-09-24T11:00:00Z' }).time).toEqual({
      from: '2026-09-24T10:30:00Z',
      to: '2026-09-24T11:00:00Z'
    });
  });

  it('says who the viewer plays with after new pairs', () => {
    const result = compare({ teams: { team_a: ['you', 'pedro'], team_b: ['carlos', 'ana'] } });
    expect(result.players).toEqual([
      { code: 'pairs', player: 'you', partner: 'pedro', before: 'carlos' }
    ]);
    expect(result.sets).toEqual([]);
    expect(result.ratingAffected).toBe(true);
  });

  it('follows the viewer to the other pair, so swapped labels are no change', () => {
    const swapped = compare({
      teams: { team_a: ['pedro', 'ana'], team_b: ['you', 'carlos'] },
      sets: [set(1, 4, 6), set(2, 6, 4)]
    });
    expect(swapped.sets).toEqual([]);
    expect(swapped.players).toEqual([]);
    const other = compare(
      { teams: { team_a: ['pedro', 'ana'], team_b: ['you', 'carlos'] }, sets: [set(1, 4, 6)] },
      null
    );
    expect(other.sets).toEqual([{ position: 2, kind: 'removed' }]);
  });

  it.each([
    ['removed', 'you'],
    ['added', 'marta']
  ])('names the players when the viewer is %s', (_name, viewer) => {
    const result = compare(
      { teams: { team_a: ['marta', 'carlos'], team_b: ['pedro', 'ana'] } },
      viewer
    );
    expect(result.players).toEqual([{ code: 'replaced', player: 'marta', instead: 'you' }]);
    expect(result.outcome).toEqual({ code: 'pairs', to: 'draw', same: true });
  });

  it('names the winners for a viewer who did not play', () => {
    const win = { ...official, sets: [set(1, 6, 4), set(2, 6, 3)] };
    const flipped = { ...win, sets: [set(1, 4, 6), set(2, 3, 6)] };
    expect(compareResults(win, flipped, 'organizer').outcome).toEqual({
      code: 'pairs',
      to: 'win',
      winners: ['pedro', 'ana'],
      same: false
    });
    expect(
      compareResults(win, { ...win, sets: [set(1, 6, 1), set(2, 6, 3)] }, null).outcome
    ).toMatchObject({ to: 'win', winners: ['you', 'carlos'], same: true });
    expect(compareResults(win, { ...win, sets: [set(1, 6, 4)] }, null).outcome).toEqual({
      code: 'pairs',
      to: 'incomplete',
      same: false
    });
  });
});
