import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAuthenticatedClient: vi.fn<() => Promise<{ client: unknown; userId: string }>>()
}));

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (value: unknown) => unknown = (value) => value;
    const builder = {
      validator: (fn: (value: unknown) => unknown) => {
        validate = fn;
        return builder;
      },
      handler:
        (fn: (context: { data: unknown }) => unknown) => async (options: { data: unknown }) =>
          fn({ data: validate(options.data) })
    };
    return builder;
  }
}));
vi.mock('../src/features/auth/auth.server', () => ({
  requireAuthenticatedClient: mocks.requireAuthenticatedClient
}));

import {
  decodeCommunityRanking,
  validateCommunityRankingInput
} from '../src/features/community/community-ranking';
import { getCommunitySkillRanking } from '../src/features/community/community-ranking.functions';

const community_id = '11111111-1111-4111-8111-111111111111';
const player_id = '22222222-2222-4222-8222-222222222222';
const row = {
  player_id,
  display_name: 'Ana',
  position: 1,
  level: 4.14,
  provisional: false,
  competitive_matches: 3,
  movement: -2,
  is_self: true
};
const ranking = {
  total: 1,
  unranked: 2,
  entries: [row],
  self: row,
  ahead: null,
  behind: null,
  tied: null,
  next_cursor: null
};

describe('community ranking decoder', () => {
  it('accepts a page, a missing name, a new place and a next cursor', () => {
    expect(decodeCommunityRanking(ranking)).toEqual(ranking);
    const other = {
      ...ranking,
      entries: [{ ...row, display_name: null, movement: null }],
      self: null,
      next_cursor: { level: 4.14, player_id }
    };
    expect(decodeCommunityRanking(other)).toEqual(other);
  });

  it.each([
    ['not an object', null],
    ['a missing field', { ...ranking, tied: undefined }],
    ['an extra field', { ...ranking, reliability: 40 }],
    ['entries that are not a list', { ...ranking, entries: {} }],
    ['a negative total', { ...ranking, total: -1 }],
    ['a row with an extra field', { ...ranking, self: { ...row, reliability_percent: 40 } }],
    ['a row with a missing field', { ...ranking, entries: [{ ...row, movement: undefined }] }],
    ['a place of zero', { ...ranking, self: { ...row, position: 0 } }],
    ['a level as text', { ...ranking, self: { ...row, level: '4.14' } }],
    ['a level above seven', { ...ranking, self: { ...row, level: 7.5 } }],
    ['a broken player id', { ...ranking, self: { ...row, player_id: 'x' } }],
    ['a fractional movement', { ...ranking, self: { ...row, movement: 1.5 } }],
    ['a numeric name', { ...ranking, self: { ...row, display_name: 3 } }],
    ['a cursor without a level', { ...ranking, next_cursor: { player_id } }]
  ])('rejects %s', (_, value) => {
    expect(() => decodeCommunityRanking(value)).toThrow('INVALID_RANKING_RESPONSE');
  });
});

describe('community ranking server function', () => {
  const rpc = vi.fn<(name: string, args: unknown) => Promise<unknown>>();

  beforeEach(() => {
    rpc.mockReset().mockResolvedValue({ data: ranking, error: null });
    mocks.requireAuthenticatedClient.mockResolvedValue({ client: { rpc }, userId: player_id });
  });

  it('reads one page with the caller session', async () => {
    const cursor = { level: 4.14, player_id };
    await expect(
      getCommunitySkillRanking({ data: { community_id, cursor, limit: 20 } })
    ).resolves.toEqual(ranking);
    expect(rpc).toHaveBeenCalledWith('get_community_skill_ranking', {
      p_community_id: community_id,
      p_after_level: 4.14,
      p_after_id: player_id,
      p_limit: 20
    });
  });

  it('reads nothing without a verified session', async () => {
    mocks.requireAuthenticatedClient.mockRejectedValue(new Error('UNAUTHENTICATED'));
    await expect(getCommunitySkillRanking({ data: { community_id } })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { community_id: 'x' },
    { community_id, limit: 101 },
    { community_id, limit: 0 },
    { community_id, cursor: { level: 4 } },
    { community_id, cursor: { level: 8, player_id } },
    { community_id, extra: true }
  ])('rejects the input %o before any read', async (input) => {
    expect(() => validateCommunityRankingInput(input)).toThrow('INVALID_RANKING_INPUT');
    await expect(getCommunitySkillRanking({ data: input })).rejects.toThrow(
      'INVALID_RANKING_INPUT'
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it('exposes only safe error codes', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'RANKING_FORBIDDEN' } });
    await expect(getCommunitySkillRanking({ data: { community_id } })).rejects.toThrow('FORBIDDEN');
    rpc.mockResolvedValue({ data: { ...ranking, total: 'many' }, error: null });
    await expect(getCommunitySkillRanking({ data: { community_id } })).rejects.toThrow(
      'INVALID_RANKING_RESPONSE'
    );
  });
});
