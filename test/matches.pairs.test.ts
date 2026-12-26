import { describe, expect, it } from 'vitest';
import { parseManagementParticipants } from '../src/features/matches/match-management-model';
import { validateSetMatchEventPlannedPairs } from '../src/features/matches/match-management.validators';
import {
  pairBalance,
  pairSplits,
  plannedSplitIndex,
  shortNames
} from '../src/features/matches/match-pairs';
import { parseMatchRoster } from '../src/features/matches/match-registration-model';

describe('pair choices', () => {
  it('splits four players three ways', () => {
    expect(pairSplits(['a', 'b', 'c', 'd'])).toEqual([
      { teamA: ['a', 'b'], teamB: ['c', 'd'] },
      { teamA: ['a', 'c'], teamB: ['b', 'd'] },
      { teamA: ['a', 'd'], teamB: ['b', 'c'] }
    ]);
  });

  it.each([
    [['team_a', 'team_a', 'team_b', 'team_b'], 0],
    [['team_b', 'team_a', 'team_b', 'team_a'], 1],
    [['team_a', 'team_b', 'team_b', 'team_a'], 2],
    [[null, null, null, null], 0]
  ] as const)('finds the set split of %s', (teams, index) => {
    expect(plannedSplitIndex([...teams])).toBe(index);
  });

  it('uses full names only when first names collide', () => {
    expect(
      shortNames(
        [{ display_name: 'Ana Gil' }, { display_name: 'Ana Paz' }, { display_name: null }],
        'Player'
      )
    ).toEqual(['Ana Gil', 'Ana Paz', 'Player']);
  });
});

describe('planned pair payloads', () => {
  const row = {
    display_name: 'Ana',
    display_level: 3,
    participation: 'playing',
    group_number: 1,
    registration_source: 'member',
    accepted_order: 1
  };

  it('reads the planned team, absent or null when there is none', () => {
    expect(parseMatchRoster([{ ...row, planned_team: 'team_b' }])?.[0]?.planned_team).toBe(
      'team_b'
    );
    expect(parseMatchRoster([row])?.[0]).not.toHaveProperty('planned_team');
    expect(parseMatchRoster([{ ...row, planned_team: null }])?.[0]).not.toHaveProperty(
      'planned_team'
    );
    expect(parseMatchRoster([{ ...row, planned_team: 'team_c' }])).toBeNull();
  });

  it('reads the saved flag of a participant', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const participant = {
      registration_id: id,
      user_id: id,
      attempt_id: id,
      lifecycle: 'accepted',
      participation: 'playing',
      accepted_order: 1,
      display_name: 'Ana',
      display_level: null
    };
    expect(
      parseManagementParticipants([{ ...participant, has_planned_pair: true }])?.[0]
        ?.has_planned_pair
    ).toBe(true);
    expect(parseManagementParticipants([participant])?.[0]).not.toHaveProperty('has_planned_pair');
  });

  it('accepts two players per team, or neither team to clear', () => {
    const [a, b, c, d] = [1, 2, 3, 4].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
    const command = { event_id: a, group_number: 1, request_id: b };
    expect(
      validateSetMatchEventPlannedPairs({ ...command, team_a: [a, b], team_b: [c, d] })
    ).toMatchObject({ team_a: [a, b], team_b: [c, d] });
    expect(
      validateSetMatchEventPlannedPairs({ ...command, team_a: null, team_b: null })
    ).toMatchObject({ team_a: null, team_b: null });
    for (const invalid of [
      { team_a: [a, b], team_b: null },
      { team_a: [a, b, c], team_b: [d] },
      { team_a: [a, a], team_b: [c, d] },
      { team_a: [a, b], team_b: [b, d] },
      { team_a: [a, b], team_b: [c, d], group_number: 0 }
    ])
      expect(() => validateSetMatchEventPlannedPairs({ ...command, ...invalid })).toThrow(
        'INVALID_MATCH_INPUT'
      );
  });
});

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
