import { describe, expect, it } from 'vitest';
import { parseMatchRoster } from '../src/features/matches/match-registration-model';

describe('accepted roster projection parser', () => {
  it('parses a well-formed roster payload and keeps the server order', () => {
    const parsed = parseMatchRoster([
      {
        display_name: 'Ada',
        display_level: 3.5,
        is_provisional: true,
        participation: 'playing',
        group_number: 1,
        reserve_position: null,
        registration_source: 'member',
        accepted_order: 1
      },
      {
        display_name: null,
        display_level: null,
        participation: 'reserve',
        group_number: null,
        reserve_position: 1,
        registration_source: 'guest',
        accepted_order: 5
      }
    ]);
    expect(parsed).toEqual([
      {
        display_name: 'Ada',
        display_level: 3.5,
        is_provisional: true,
        participation: 'playing',
        group_number: 1,
        reserve_position: null,
        registration_source: 'member',
        accepted_order: 1
      },
      {
        display_name: null,
        display_level: null,
        is_provisional: false,
        participation: 'reserve',
        group_number: null,
        reserve_position: 1,
        registration_source: 'guest',
        accepted_order: 5
      }
    ]);
  });

  it('degrades malformed rows to null instead of throwing', () => {
    const valid = {
      display_name: 'Ada',
      display_level: 3.5,
      is_provisional: false,
      participation: 'playing',
      group_number: 1,
      reserve_position: null,
      registration_source: 'member',
      accepted_order: 1
    };
    const malformed: unknown[] = [
      null,
      undefined,
      42,
      'x',
      {},
      [valid, null],
      [valid, { ...valid, accepted_order: 0 }],
      [valid, { ...valid, participation: 'bogus' }],
      [valid, { ...valid, registration_source: 'nobody' }],
      [valid, { ...valid, group_number: null }],
      [valid, { ...valid, group_number: 0 }],
      [valid, { ...valid, display_level: '3.5' }],
      [valid, { ...valid, is_provisional: 'true' }],
      [valid, { ...valid, is_provisional: null }],
      [{ ...valid, participation: 'reserve', group_number: null, reserve_position: null }],
      [{ ...valid, participation: 'reserve', group_number: 1, reserve_position: null }]
    ];
    for (const payload of malformed) {
      expect(() => parseMatchRoster(payload)).not.toThrow();
      expect(parseMatchRoster(payload)).toBeNull();
    }
  });
});
