import { describe, expect, it } from 'vitest';
import { decodeHistoryPage } from '../src/features/statistics/statistics-decoders';
import {
  decodeHistoryCursor,
  encodeHistoryCursor,
  validateStatisticsHistoryInput
} from '../src/features/statistics/statistics.validators';

const id = '11111111-1111-4111-8111-111111111111';
const instant = '2030-01-01T12:30:00.123456Z';

describe('history partner', () => {
  const item = {
    key: `g:${id}`,
    kind: 'group',
    event_id: id,
    group_number: 1,
    game_group_id: id,
    status: 'pending',
    match_type: 'friendly',
    community_id: id,
    community_name: 'Community',
    league_id: null,
    league_name: null,
    venue_name: 'Court',
    timezone: 'UTC',
    sort_at: instant,
    played_at: instant,
    viewer_side: 'team_a',
    outcome: null,
    classification: null,
    sets: null,
    sets_a: null,
    sets_b: null,
    games_a: null,
    games_b: null,
    rating_delta: null
  };
  const decode = (extra: Record<string, unknown>) =>
    decodeHistoryPage({
      items: [{ ...item, ...extra }],
      next_cursor: null,
      statistics_revision: 1,
      limit: 20
    }).items[0]!;

  it('is optional, and tells no partner from a partner without a name', () => {
    expect(decode({})).not.toHaveProperty('partner');
    expect(decode({ partner: null }).partner).toBeNull();
    expect(decode({ partner: { display_name: null } }).partner).toEqual({ display_name: null });
    expect(decode({ partner: { display_name: 'Ana' }, opponents: ['Bia'] })).toMatchObject({
      partner: { display_name: 'Ana' },
      opponents: ['Bia']
    });
  });

  it('refuses a partner id or any other field', () => {
    for (const partner of [{ display_name: 'Ana', user_id: id }, {}, 'Ana'])
      expect(() => decode({ partner })).toThrow('INVALID_STATISTICS_RESPONSE');
  });
});

describe('history cursor validation', () => {
  it('round trips a revision and stable key', () => {
    const cursor = encodeHistoryCursor(3, { at: instant, key: id });
    expect(decodeHistoryCursor(cursor)).toEqual({ revision: 3, at: instant, key: id });
    expect(validateStatisticsHistoryInput({ cursor }).limit).toBe(20);
  });

  it.each([
    { at: instant, key: `g:${'-'.repeat(36)}` },
    { at: instant, key: `e:${'-'.repeat(36)}:1` },
    { at: '2030-02-31T12:30:00.123456Z', key: id }
  ])('rejects malformed keysets', (position) => {
    expect(() => decodeHistoryCursor(encodeHistoryCursor(3, position))).toThrow(
      'INVALID_STATISTICS_INPUT'
    );
  });
});
