import { describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { HomeData } from '../src/features/home/home-contracts';

const mocks = vi.hoisted(() => ({
  getHome: vi.fn<(request: { data: { community_id: string | null } }) => Promise<HomeData>>(),
  listMyAdminCommunities: vi.fn<() => Promise<{ id: string; name: string }[]>>(async () => []),
  getCommunityOverview: vi.fn<(request: unknown) => Promise<unknown>>(),
  getCommunitySkillRanking: vi.fn<(request: unknown) => Promise<unknown>>(),
  getLeagueViewerContext: vi.fn<(request: unknown) => Promise<unknown>>(),
  listPublicCommunities: vi.fn<(request: unknown) => Promise<unknown>>(),
  listMatchEvents: vi.fn<(request: unknown) => Promise<unknown>>(),
  getCommunityStatistics: vi.fn<(request: unknown) => Promise<unknown>>(),
  listMyCommunityNotifications: vi.fn<() => Promise<unknown[]>>()
}));
const {
  getHome,
  listMyAdminCommunities,
  getCommunityOverview,
  getCommunitySkillRanking,
  getLeagueViewerContext,
  listPublicCommunities,
  listMatchEvents,
  getCommunityStatistics,
  listMyCommunityNotifications
} = mocks;
vi.mock('../src/features/home/home.functions', () => ({ getHome: mocks.getHome }));
vi.mock('../src/features/community/community-admin.functions', () => ({
  listMyAdminCommunities: mocks.listMyAdminCommunities
}));
vi.mock('../src/features/community/community.functions', () => ({
  getCommunityOverview: mocks.getCommunityOverview,
  listPublicCommunities: mocks.listPublicCommunities
}));
vi.mock('../src/features/leagues/league.functions', () => ({
  getLeagueViewerContext: mocks.getLeagueViewerContext
}));
vi.mock('../src/features/matches/matches.functions', () => ({
  listMatchEvents: mocks.listMatchEvents
}));
vi.mock('../src/features/statistics/statistics-community.functions', () => ({
  getCommunityStatistics: mocks.getCommunityStatistics
}));
vi.mock('../src/features/community/community-ranking.functions', () => ({
  getCommunitySkillRanking: mocks.getCommunitySkillRanking
}));
vi.mock('../src/features/community/community-request.functions', () => ({
  listMyCommunityNotifications: mocks.listMyCommunityNotifications
}));

import {
  loadCommunitySurface,
  parseRankingSearch,
  resolveCommunitySurface
} from '../src/features/community/community-surface';

const id = '00000000-0000-4000-8000-00000000000a';
const selected = { id, name: 'Club' };
const home: HomeData = {
  asOf: '2030-06-01T12:00:00.000Z',
  communities: { status: 'ok', value: [selected] },
  my_communities: [],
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
    listMyAdminCommunities.mockResolvedValueOnce([]);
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

  const facts = { role: 'member', member_count: 70, pending_count: null };
  const self = { position: 4, movement: 2 };
  const events = [{ event_id: 'e1' }, { event_id: 'e2' }];
  const league: HomeData['ranking'] = {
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
          movement: null,
          detail: {
            timezone: 'UTC',
            start_date: '2030-05-01',
            end_date: null,
            end_mode: 'manual',
            participants: 12,
            self: {
              display_name: 'Me',
              position: 2,
              wins: 6,
              losses: 2,
              draws: 1,
              isSelf: true,
              matches: 9,
              sets_won: 0,
              sets_lost: 0,
              set_differential: 0
            },
            ahead: null,
            behind: null,
            tied: null
          }
        }
      }
    }
  };

  /** Every read of the overview answers. */
  function answer(overrides: Partial<HomeData> = {}, role: Record<string, unknown> = facts) {
    getHome.mockReset().mockResolvedValue({ ...home, ranking: league, ...overrides });
    getCommunityOverview.mockReset().mockResolvedValue(role);
    listMatchEvents.mockReset().mockResolvedValue({ items: events, as_of: home.asOf });
    getCommunitySkillRanking.mockReset().mockResolvedValue({ total: 86, self, entries: [{}] });
    getCommunityStatistics.mockReset().mockResolvedValue({
      status: 'ok',
      value: {
        months: [
          { month: '2030-03', groups: 4 },
          { month: '2030-04', groups: 7 },
          { month: '2030-05', groups: 7 },
          { month: '2030-06', groups: 0 }
        ]
      }
    });
    listMyCommunityNotifications.mockReset().mockResolvedValue([]);
    listPublicCommunities.mockReset().mockResolvedValue({ communities: [{ id: 'p' }] });
    listMyAdminCommunities.mockClear();
  }

  it('reads each part of the overview from its source', async () => {
    answer();
    await expect(loadCommunitySurface(id, 'overview')).resolves.toMatchObject({
      status: 'ready',
      facts,
      role: 'member',
      pending: null,
      upcoming: { items: events, asOf: home.asOf },
      members: { total: 86, self },
      league: {
        status: 'ok',
        id: 'l1',
        name: 'Autumn',
        players: 12,
        unplayed: false,
        self: { position: 2, wins: 6, losses: 2, draws: 1 }
      },
      // The latest of the months with the most matches.
      busiest: '2030-05',
      inbox: { items: [], error: false }
    });
    // Two matches of the Available list, and the ranking of the Ranking tab.
    expect(listMatchEvents).toHaveBeenLastCalledWith({
      data: { entry: 'available', community_id: id, limit: 2 }
    });
    expect(getCommunitySkillRanking).toHaveBeenLastCalledWith({
      data: { community_id: id, limit: 1 }
    });
    // Nothing of administration is read or answered for a member.
    expect(listMyAdminCommunities).not.toHaveBeenCalled();
    expect(JSON.stringify(await loadCommunitySurface(id, 'overview'))).not.toMatch(
      /adminCommunities|adminContext|joinRequests/
    );
  });

  it('gives an admin the exact request count', async () => {
    answer({}, { role: 'admin', member_count: 70, pending_count: 120 });
    await expect(loadCommunitySurface(id, 'overview')).resolves.toMatchObject({
      role: 'admin',
      pending: 120
    });
  });

  it('lets each part fail alone', async () => {
    answer({
      my_communities: [
        { id, name: 'Club', relation: 'member', role: 'admin', member_count: 3, pending_count: 2 }
      ],
      ranking: { status: 'error' }
    });
    const lost = () => Promise.reject(new Error('boom'));
    getCommunityOverview.mockImplementation(lost);
    listMatchEvents.mockImplementation(lost);
    getCommunitySkillRanking.mockImplementation(lost);
    getCommunityStatistics.mockResolvedValue({ status: 'error', code: 'STATISTICS_UNAVAILABLE' });
    listMyCommunityNotifications.mockImplementation(lost);
    await expect(loadCommunitySurface(id, 'overview')).resolves.toMatchObject({
      facts: null,
      // The switcher's own read still says who runs the community.
      role: 'admin',
      pending: 2,
      upcoming: null,
      members: null,
      league: { status: 'failed' },
      busiest: null,
      inbox: { items: null, error: true },
      readFailures: ['league', 'facts+role+pending', 'upcoming', 'members', 'busiest', 'inbox']
    });
  });

  it('has no League row without an active League, and no month without a match', async () => {
    answer({ ranking: home.ranking });
    getCommunityStatistics.mockResolvedValue({ status: 'ok', value: { months: [] } });
    await expect(loadCommunitySurface(id, 'overview')).resolves.toMatchObject({
      league: { status: 'none' },
      busiest: null
    });
  });

  it('offers communities to join to a player without one', async () => {
    const none: Partial<HomeData> = {
      communities: { status: 'empty' },
      selection: { selectedId: null, requestedUnavailable: false }
    };
    answer(none);
    await expect(loadCommunitySurface(null, 'overview')).resolves.toMatchObject({
      status: 'empty',
      suggestions: [{ id: 'p' }],
      inbox: { items: [], error: false }
    });
    expect(listPublicCommunities).toHaveBeenLastCalledWith({
      data: { join_policy: 'instant', limit: 20, offset: 0 }
    });
    expect(getCommunityOverview).not.toHaveBeenCalled();
    listPublicCommunities.mockRejectedValueOnce(new Error('boom'));
    await expect(loadCommunitySurface(null, 'overview')).resolves.toMatchObject({
      suggestions: null,
      readFailures: ['suggestions']
    });
  });

  it('fails the page only for a lost session', async () => {
    answer();
    getCommunityOverview.mockRejectedValueOnce(new Error('UNAUTHENTICATED'));
    await expect(loadCommunitySurface(id, 'overview')).rejects.toThrow('UNAUTHENTICATED');
    listMatchEvents.mockRejectedValueOnce(new Error('UNAUTHENTICATED'));
    await expect(loadCommunitySurface(id, 'overview')).rejects.toThrow('UNAUTHENTICATED');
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
