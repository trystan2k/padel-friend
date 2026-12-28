import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMatchCard } from './helpers/match-fixtures';

const mocks = vi.hoisted(() => ({
  list: vi.fn<(input: { data: Record<string, unknown> }) => Promise<unknown>>(),
  chrome: vi.fn<(input: unknown) => Promise<unknown>>(),
  mine: vi.fn<(input: unknown) => Promise<unknown>>()
}));
vi.mock('../src/features/matches/my-matches.functions', () => ({ getMyMatches: mocks.mine }));
vi.mock('../src/features/matches/matches.functions', () => ({ listMatchEvents: mocks.list }));
vi.mock('../src/features/matches/matches-chrome.functions', () => ({
  getMatchesChrome: mocks.chrome
}));
import { loadMatches } from '../src/features/matches/load-matches';

const community = '11111111-1111-4111-8111-111111111111';
const chrome = { communities: [], community_id: null, unavailable: false, unread: 0, level: 3.5 };
const found = { items: [makeMatchCard()], next_cursor: null, as_of: '2026-10-01T00:00:00Z' };
const none = { items: [], next_cursor: null, as_of: null };
const asked = () => mocks.list.mock.calls.map(([input]) => input.data);

beforeEach(() => {
  mocks.list.mockReset().mockResolvedValue(found);
  mocks.chrome.mockReset().mockResolvedValue(chrome);
});

describe('matches page data', () => {
  it('marks a read that got no response, and no other failure', async () => {
    mocks.list.mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await loadMatches('available', {})).list).toMatchObject({ failed: true, lost: true });
    mocks.list.mockResolvedValue(found);
    mocks.chrome.mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await loadMatches('available', {})).list.lost).toBe(true);
    mocks.chrome.mockResolvedValue(chrome);
    mocks.list.mockRejectedValue(new Error('OPERATION_FAILED'));
    expect((await loadMatches('available', {})).list.lost).toBeUndefined();
  });

  it('reads all matches with no filter on a first visit', async () => {
    const data = await loadMatches('available', {});
    expect(asked()).toEqual([{ entry: 'available', limit: 20 }]);
    expect(data.list).toMatchObject({ failed: false, asOf: found.as_of, suggestions: [] });
  });
  it('filters Available in the request, and only the community on other tabs', async () => {
    const search = { community, level: true, today: true, type: 'friendly' } as const;
    await loadMatches('available', search);
    expect(asked()[0]).toEqual({
      entry: 'available',
      limit: 20,
      community_id: community,
      my_level: true,
      today: true,
      event_type: 'friendly'
    });
    mocks.list.mockClear();
    const past = await loadMatches('past', search);
    // Past lists only what the caller organized without playing; history is read by the route.
    expect(asked()).toEqual([{ entry: 'organized_past', limit: 20, community_id: community }]);
    expect(past.list.requested).toEqual(search);
  });
  it('reads My matches with its first sections, for the chosen community only', async () => {
    const reply = [makeMatchCard()];
    mocks.mine.mockReset().mockResolvedValue({ ...found, reply, next: null });
    const data = await loadMatches('my', { community, today: true });
    expect(mocks.mine).toHaveBeenCalledExactlyOnceWith({ data: { community_id: community } });
    expect(mocks.list).not.toHaveBeenCalled();
    expect(data.list).toMatchObject({ items: found.items, lead: { reply, next: null } });
    mocks.mine.mockRejectedValue(new Error('down'));
    expect((await loadMatches('my', {})).list).toMatchObject({ failed: true, items: [] });
  });
  it('reads all communities again when the requested one is not available', async () => {
    mocks.chrome.mockResolvedValue({ ...chrome, unavailable: true });
    const data = await loadMatches('available', { community });
    expect(asked()).toHaveLength(2);
    expect(asked()[1]).toEqual({ entry: 'available', limit: 20 });
    expect(data.list.filters.community_id).toBeNull();
  });
  it('ignores My level for a player without a level', async () => {
    mocks.chrome.mockResolvedValue({ ...chrome, level: null });
    const data = await loadMatches('available', { level: true });
    expect(asked().at(-1)).toEqual({ entry: 'available', limit: 20 });
    expect(data.list.filters.my_level).toBe(false);
  });
  it('drops Today, then the type, for suggestions and keeps level and community', async () => {
    mocks.list.mockResolvedValueOnce(none).mockResolvedValueOnce(none).mockResolvedValueOnce(found);
    const data = await loadMatches('available', {
      community,
      level: true,
      today: true,
      type: 'friendly'
    });
    const base = { entry: 'available', limit: 2, community_id: community, my_level: true };
    expect(asked().slice(1)).toEqual([{ ...base, event_type: 'friendly' }, base]);
    expect(data.list.suggestions).toHaveLength(1);
  });
  it('suggests nothing when no wider choice exists or the read fails', async () => {
    mocks.list.mockResolvedValue(none);
    await loadMatches('available', { level: true });
    expect(asked()).toHaveLength(1);
    mocks.list.mockReset().mockResolvedValueOnce(none).mockRejectedValueOnce(new Error('down'));
    const data = await loadMatches('available', { today: true });
    expect(data.list).toMatchObject({ failed: false, suggestions: [] });
  });
  it('marks a failed read instead of an empty list', async () => {
    mocks.list.mockRejectedValue(new Error('down'));
    mocks.chrome.mockRejectedValue(new Error('down'));
    const data = await loadMatches('available', { today: true });
    expect(data).toMatchObject({ chrome: null, list: { failed: true, items: [] } });
  });
});
