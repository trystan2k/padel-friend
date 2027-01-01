import { describe, expect, it } from 'vitest';
import { seasonLength, takesAn } from '../src/features/leagues/season-length';

describe('season length', () => {
  it('counts both days and reads whole weeks as weeks', () => {
    // 1 September to 23 November is 84 days.
    expect(seasonLength('2030-09-01', '2030-11-23')).toEqual({ unit: 'weeks', count: 12 });
    expect(seasonLength('2030-09-01', '2030-09-07')).toEqual({ unit: 'weeks', count: 1 });
    expect(seasonLength('2025-01-06', '2025-03-28')).toEqual({ unit: 'days', count: 82 });
    expect(seasonLength('2030-09-01', '2030-09-01')).toEqual({ unit: 'days', count: 1 });
  });

  it.each([
    // Spring forward and fall back in Europe/Madrid and America/Sao_Paulo-like dates.
    ['2030-03-25', '2030-04-07'],
    ['2030-10-21', '2030-11-03']
  ])('is not changed by a clock change between %s and %s', (start, end) => {
    expect(seasonLength(start, end)).toEqual({ unit: 'weeks', count: 2 });
  });

  it('spans leap days and years', () => {
    expect(seasonLength('2028-02-28', '2028-03-01')).toEqual({ unit: 'days', count: 3 });
    expect(seasonLength('2030-12-31', '2031-01-01')).toEqual({ unit: 'days', count: 2 });
  });

  it('has no length for a missing, impossible or reversed date', () => {
    expect(seasonLength('', '2030-09-01')).toBeNull();
    expect(seasonLength('2030-09-01', '')).toBeNull();
    expect(seasonLength('2030-02-01', '2030-02-30')).toBeNull();
    expect(seasonLength('2030-09-02', '2030-09-01')).toBeNull();
  });

  it('knows which numbers take "an" in English', () => {
    expect([8, 11, 18, 80, 89, 800, 11000].map(takesAn)).toEqual(Array(7).fill(true));
    expect([1, 2, 12, 84, 100, 110, 180].map(takesAn)).toEqual([
      false,
      false,
      false,
      true,
      false,
      false,
      false
    ]);
  });
});
