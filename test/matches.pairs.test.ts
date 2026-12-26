import { describe, expect, it } from 'vitest';
import { pairBalance } from '../src/features/matches/match-pairs';

describe('pairBalance', () => {
  it('averages each pair and both pairs', () => {
    expect(pairBalance([3.82, 3.78], [3.55, 4.05])).toEqual({
      teamA: 3.8,
      teamB: 3.8,
      overall: 3.8,
      even: true
    });
  });

  it.each([
    [0.1, true],
    [0.11, false]
  ])('treats averages %s apart as even: %s', (apart, even) => {
    expect(pairBalance([3 + apart, 3 + apart], [3, 3])?.even).toBe(even);
    expect(pairBalance([3, 3], [3 + apart, 3 + apart])?.even).toBe(even);
  });

  it('rounds a half hundredth up', () => {
    expect(pairBalance([3.69, 3.7], [3.69, 3.7])?.teamA).toBe(3.7);
  });

  it('is unknown when any level is missing', () => {
    expect(pairBalance([3, null], [3, 3])).toBeNull();
    expect(pairBalance([3, 3], [null, 3])).toBeNull();
  });
});
