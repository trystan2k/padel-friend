import { describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { HomeData } from '../src/features/home/home-contracts';

const {
  getHome,
  listMyAdminCommunities,
  searchCommunityMembers,
  getCommunitySkillRanking,
  getLeagueViewerContext
} = vi.hoisted(() => ({
  getCommunitySkillRanking: vi.fn<(request: unknown) => Promise<unknown>>(),
  getLeagueViewerContext: vi.fn<(request: unknown) => Promise<unknown>>(),
  getHome: vi.fn<(request: { data: { community_id: string | null } }) => Promise<HomeData>>(),
  listMyAdminCommunities: vi.fn<() => Promise<{ id: string; name: string }[]>>(async () => []),
  searchCommunityMembers:
    vi.fn<(request: { data: Record<string, unknown> }) => Promise<unknown[]>>()
}));
vi.mock('../src/features/home/home.functions', () => ({ getHome }));
vi.mock('../src/features/community/community-admin.functions', () => ({
  listMyAdminCommunities,
  getCommunityAdminContext: vi.fn<() => Promise<null>>(async () => null),
  searchCommunityMembers
}));
vi.mock('../src/features/community/community.functions', () => ({
  getPublicCommunity: vi.fn<() => Promise<null>>(async () => null)
}));
vi.mock('../src/features/leagues/league.functions', () => ({
  listMyLeagueCommunities: async () => [],
  getLeagueViewerContext
}));
vi.mock('../src/features/community/community-ranking.functions', () => ({
  getCommunitySkillRanking
}));
vi.mock('../src/features/level-reviews/level-review.functions', () => ({
  getLevelReviewAccess: async () => ({ is_platform_admin: false })
}));
vi.mock('../src/features/community/community-request.functions', () => ({
  listMyCommunityNotifications: async () => []
}));

import {
  JOIN_REQUEST_PAGE_SIZE,
  joinRequestCount,
  loadCommunitySurface,
  parseRankingSearch,
  resolveCommunitySurface
} from '../src/features/community/community-surface';

const id = '00000000-0000-4000-8000-00000000000a';
const selected = { id, name: 'Club' };
const home: HomeData = {
  asOf: '2030-06-01T12:00:00.000Z',
  communities: { status: 'ok', value: [selected] },
  selection: { selectedId: id, requestedUnavailable: false },
  matches: { status: 'empty' },
  actions: { status: 'empty' },
  ranking: { status: 'ok', value: { skill: { status: 'error' }, league: { status: 'empty' } } },
  activity: { status: 'empty' },
  timezone: null,
  places: { status: 'unavailable' },
  open_matches: null,
  member_count: null,
  unread: 0
};

describe('community surface loader', () => {
  it('reads the first ranking page for the selected membership', async () => {
    const members = { total: 1 };
    getCommunitySkillRanking.mockResolvedValueOnce(members);
    getHome.mockResolvedValueOnce(home);
    await expect(loadCommunitySurface(id.toUpperCase(), 'ranking')).resolves.toMatchObject({
      status: 'ready',
      selected,
      asOf: home.asOf,
      ranking: home.ranking,
      members,
      // No active League: no next match to read.
      viewer: null
    });
    expect(getHome).toHaveBeenLastCalledWith({ data: { community_id: id } });
    expect(getCommunitySkillRanking).toHaveBeenLastCalledWith({ data: { community_id: id } });
    expect(getLeagueViewerContext).not.toHaveBeenCalled();
  });

  it('reads the viewer context of the active League, and each part fails alone', async () => {
    const withLeague: HomeData = {
      ...home,
      ranking: {
        status: 'ok',
        value: {
          skill: { status: 'error' },
          league: {
            status: 'ok',
            value: {
              league_id: 'l1',
              name: 'Autumn',
              activeCount: 1,
              activeCountExact: true,
              top: [],
              self: null,
              movement: null
            }
          }
        }
      }
    };
    getHome.mockResolvedValue(withLeague);
    getCommunitySkillRanking.mockRejectedValueOnce(new Error('boom'));
    getLeagueViewerContext.mockResolvedValueOnce({ next_match: null });
    await expect(loadCommunitySurface(id, 'ranking')).resolves.toMatchObject({
      members: null,
      viewer: { next_match: null },
      readFailures: ['members']
    });
    expect(getLeagueViewerContext).toHaveBeenLastCalledWith({ data: { league_id: 'l1' } });
    getCommunitySkillRanking.mockResolvedValueOnce({ total: 2 });
    getLeagueViewerContext.mockRejectedValueOnce(new Error('boom'));
    await expect(loadCommunitySurface(id, 'ranking')).resolves.toMatchObject({
      members: { total: 2 },
      viewer: null
    });
    // Only a lost session fails the page.
    getCommunitySkillRanking.mockRejectedValueOnce(new Error('UNAUTHENTICATED'));
    getLeagueViewerContext.mockResolvedValueOnce(null);
    await expect(loadCommunitySurface(id, 'ranking')).rejects.toThrow('UNAUTHENTICATED');
    getHome.mockReset();
  });

  it('does not project another community’s data into an unauthorized URL', async () => {
    getHome.mockResolvedValueOnce(home);
    await expect(loadCommunitySurface('invalid', 'overview')).resolves.toEqual({
      status: 'denied',
      communities: [selected],
      unread: 0
    });
  });

  it('reads join requests once for the selected community admin and proves exact counts only from a short page', async () => {
    listMyAdminCommunities.mockResolvedValueOnce([selected]);
    searchCommunityMembers.mockResolvedValueOnce([{}, {}, {}]);
    getHome.mockResolvedValueOnce(home);
    await expect(loadCommunitySurface(id, 'overview')).resolves.toMatchObject({
      joinRequests: { status: 'ok', total: 3, exact: true }
    });
    expect(searchCommunityMembers).toHaveBeenCalledTimes(1);
    expect(searchCommunityMembers).toHaveBeenLastCalledWith({
      data: {
        community_id: id,
        query: '',
        status: 'pending',
        offset: 0,
        limit: JOIN_REQUEST_PAGE_SIZE
      }
    });
  });

  it('presents an exact zero and a full page as a lower bound', () => {
    expect(joinRequestCount([])).toEqual({ status: 'ok', total: 0, exact: true });
    expect(joinRequestCount(Array.from({ length: JOIN_REQUEST_PAGE_SIZE }))).toEqual({
      status: 'ok',
      total: JOIN_REQUEST_PAGE_SIZE,
      exact: false
    });
  });

  it('never reads join requests for a non-admin or an admin of another community', async () => {
    searchCommunityMembers.mockClear();
    listMyAdminCommunities.mockResolvedValueOnce([]);
    getHome.mockResolvedValueOnce(home);
    await expect(loadCommunitySurface(id, 'overview')).resolves.toMatchObject({
      joinRequests: { status: 'unavailable' }
    });
    listMyAdminCommunities.mockResolvedValueOnce([
      { id: '00000000-0000-4000-8000-00000000000b', name: 'Other' }
    ]);
    getHome.mockResolvedValueOnce(home);
    await expect(loadCommunitySurface(id, 'overview')).resolves.toMatchObject({
      joinRequests: { status: 'unavailable' }
    });
    expect(searchCommunityMembers).not.toHaveBeenCalled();
  });

  it('localizes a failed non-authentication read as unavailable and rethrows authentication', async () => {
    listMyAdminCommunities.mockResolvedValue([selected]);
    getHome.mockResolvedValue(home);
    searchCommunityMembers.mockRejectedValueOnce(new Error('boom'));
    await expect(loadCommunitySurface(id, 'overview')).resolves.toMatchObject({
      joinRequests: { status: 'unavailable' }
    });
    searchCommunityMembers.mockRejectedValueOnce(new Error('UNAUTHENTICATED'));
    await expect(loadCommunitySurface(id, 'overview')).rejects.toThrow('UNAUTHENTICATED');
    listMyAdminCommunities.mockReset();
    listMyAdminCommunities.mockResolvedValue([]);
    getHome.mockReset();
  });

  it('distinguishes a failed membership read from empty membership', () => {
    expect(resolveCommunitySurface({ ...home, communities: { status: 'error' } }, null)).toEqual({
      status: 'error'
    });
    expect(resolveCommunitySurface({ ...home, communities: { status: 'empty' } }, null)).toEqual({
      status: 'empty'
    });
  });

  it('only accepts the league search value, making skill the canonical default', () => {
    expect(parseRankingSearch({ by: 'league' })).toEqual({ by: 'league' });
    expect(parseRankingSearch({ by: ['league'] })).toEqual({});
    expect(parseRankingSearch({ by: 'skill' })).toEqual({});
  });

  it.each(['en', 'pt-BR', 'es'] as const)(
    'has localized labels and truthful states in %s',
    (locale) => {
      const localized = createI18n(locale);
      const bundle = localized.getResourceBundle(locale, 'translation').communitySurface;
      const english = localized.getResourceBundle('en', 'translation').communitySurface;
      const entries = (value: object, path = ''): [string, unknown][] =>
        Object.entries(value).flatMap(([key, child]) =>
          typeof child === 'object' ? entries(child, `${path}${key}.`) : [[path + key, child]]
        );
      expect(entries(bundle).map(([key]) => key)).toEqual(entries(english).map(([key]) => key));
      expect(localized.t('communitySurface.selfName', { name: 'Alex' })).toContain('Alex');
      expect(
        entries(bundle).every(([, value]) => typeof value === 'string' && value.length > 0)
      ).toBe(true);
    }
  );
});
