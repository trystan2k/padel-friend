import { describe, expect, it } from 'vitest';
import { finalResult, podiumPlaces } from '../src/features/leagues/final-result';

const row = (id: string, position: number, award_eligible = true) => ({
  id,
  position,
  award_eligible
});
const ids = (rows: { id: string }[]) => rows.map((entry) => entry.id);

describe('finalResult', () => {
  it('names the best qualified place, never a player below the minimum', () => {
    const result = finalResult([row('a', 1, false), row('b', 2), row('c', 3)]);
    expect(ids(result.winners)).toEqual(['b']);
    expect(result.runnerUp?.id).toBe('c');
  });

  it('names everyone in a shared place', () => {
    const result = finalResult([row('a', 1), row('b', 1), row('c', 3)]);
    expect(ids(result.winners)).toEqual(['a', 'b']);
    expect(result.runnerUp?.id).toBe('c');
  });

  it('names nobody when nobody qualified', () => {
    expect(finalResult([row('a', 1, false)])).toEqual({ winners: [], runnerUp: undefined });
    expect(finalResult([])).toEqual({ winners: [], runnerUp: undefined });
  });
});

describe('podiumPlaces', () => {
  const places = (rows: ReturnType<typeof row>[]) =>
    podiumPlaces(rows).map(({ entry, place }) => `${entry.id}${place}`);

  it('numbers qualified players only, without a gap for the others', () => {
    expect(
      places([row('a', 1, false), row('b', 2), row('c', 3), row('d', 4), row('e', 5)])
    ).toEqual(['b1', 'c2', 'd3']);
  });

  it('gives shared places one number', () => {
    expect(places([row('a', 1), row('b', 1), row('c', 3), row('d', 4)])).toEqual([
      'a1',
      'b1',
      'c3'
    ]);
    expect(places([row('a', 1), row('b', 2), row('c', 2), row('d', 2)])).toEqual([
      'a1',
      'b2',
      'c2',
      'd2'
    ]);
  });

  it('is empty when nobody qualified', () => {
    expect(places([row('a', 1, false)])).toEqual([]);
  });
});
