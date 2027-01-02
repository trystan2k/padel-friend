import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerClient } from '../src/features/player/player.server';
import { observed } from './helpers/observed';

const mocks = vi.hoisted(() => ({
  memberships: vi.fn<() => Promise<{ id: string; name: string }[]>>(),
  unread: vi.fn<() => Promise<number | null>>(),
  mine: vi.fn<() => Promise<unknown[]>>()
}));
vi.mock('../src/features/community/memberships.server', () => ({
  readMemberships: mocks.memberships,
  readUnread: mocks.unread,
  readMyCommunities: mocks.mine
}));
import { readMatchesChrome } from '../src/features/matches/matches-chrome.server';

const id = '11111111-1111-4111-8111-111111111111';
function client(result: { data: unknown; error: unknown }) {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: () => Promise.resolve(result)
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a two-call test double
  return { from: () => query } as unknown as PlayerClient;
}
const rated = client({ data: { display_level: 3.82 }, error: null });

beforeEach(() => {
  mocks.memberships.mockReset().mockResolvedValue([{ id, name: 'Club' }]);
  mocks.unread.mockReset().mockResolvedValue(2);
  mocks.mine
    .mockReset()
    .mockResolvedValue([{ id, name: 'Club', relation: 'requested', since: '' }]);
});

describe('matches chrome', () => {
  it('keeps a community of the caller and reports the level', async () => {
    expect(await readMatchesChrome(rated, 'user', { community_id: id })).toEqual({
      communities: [{ id, name: 'Club' }],
      my_communities: [{ id, name: 'Club', relation: 'requested', since: '' }],
      community_id: id,
      unavailable: false,
      unread: 2,
      level: 3.82
    });
  });
  it('falls back to all communities for one that is not the caller’s', async () => {
    const result = await readMatchesChrome(rated, 'user', { community_id: 'other' });
    expect(result).toMatchObject({ community_id: null, unavailable: true });
  });
  it('never widens the request when memberships cannot be read', async () => {
    mocks.memberships.mockRejectedValue(new Error('down'));
    const result = await readMatchesChrome(rated, 'user', { community_id: 'other' });
    expect(result).toMatchObject({ communities: null, community_id: 'other', unavailable: false });
  });
  it('notes a swallowed read failure and answers as before', async () => {
    mocks.unread.mockRejectedValue(new Error('down'));
    const { value, lines } = await observed(() =>
      readMatchesChrome(rated, 'user', { community_id: id })
    );
    expect(value).toMatchObject({ unread: null, level: 3.82 });
    expect(lines).toMatchObject([{ code: 'PARTIAL', failure: 'UNKNOWN' }]);
  });
  it('keeps the names when the switcher rows cannot be read', async () => {
    mocks.mine.mockRejectedValue(new Error('down'));
    const result = await readMatchesChrome(rated, 'user', { community_id: id });
    expect(result).toMatchObject({ my_communities: null, communities: [{ id, name: 'Club' }] });
  });
  it('tells a missing level from an unread one', async () => {
    const without = client({ data: null, error: null });
    expect((await readMatchesChrome(without, 'user', { community_id: null })).level).toBeNull();
    const broken = client({ data: null, error: { message: 'down' } });
    expect(await readMatchesChrome(broken, 'user', { community_id: null })).not.toHaveProperty(
      'level'
    );
  });
  it('propagates a lost session', async () => {
    const expired = client({ data: null, error: { code: 'PGRST301' } });
    await expect(readMatchesChrome(expired, 'user', { community_id: null })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
  });
});
