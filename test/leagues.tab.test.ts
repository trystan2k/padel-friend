import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LEAGUE_COMMUNITY_ID,
  LEAGUE_ID,
  makeLeagueDto,
  makeLeagueList,
  makeLiveStandings
} from './helpers/league-dto-fixtures';

const mocks = vi.hoisted(() => ({
  listLeagues: vi.fn<() => Promise<unknown>>(),
  positions: vi.fn<() => Promise<unknown>>(),
  standings: vi.fn<() => Promise<unknown>>(),
  viewer: vi.fn<() => Promise<unknown>>(),
  context: vi.fn<() => Promise<unknown>>(),
  chrome: vi.fn<() => Promise<unknown>>()
}));
vi.mock('../src/features/leagues/league.functions', () => ({
  listLeagues: mocks.listLeagues,
  getMyLeaguePositions: mocks.positions,
  getLeagueStandings: mocks.standings,
  getLeagueViewer: mocks.viewer,
  getLeagueViewerContext: mocks.context
}));
vi.mock('../src/features/matches/matches-chrome.functions', () => ({
  getMatchesChrome: mocks.chrome
}));

import { loadLeaguesTab } from '../src/features/leagues/leagues-tab';

const communities = [{ id: LEAGUE_COMMUNITY_ID, name: 'Club' }];

async function loadShown() {
  const data = await loadLeaguesTab(LEAGUE_COMMUNITY_ID);
  if ('refused' in data) throw new Error(data.refused);
  return data;
}

describe('loadLeaguesTab', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.listLeagues.mockResolvedValue(makeLeagueList([makeLeagueDto({ status: 'active' })]));
    mocks.chrome.mockResolvedValue({ communities, unread: 2 });
    mocks.positions.mockResolvedValue([]);
    mocks.standings.mockResolvedValue(makeLiveStandings([]));
    mocks.viewer.mockResolvedValue({ user_id: 'me' });
    mocks.context.mockResolvedValue(null);
  });

  it('reads the table and the viewer of the active League only when there is one', async () => {
    const data = await loadShown();
    expect(data).toMatchObject({ communities, unread: 2, viewerId: 'me' });
    expect(data.readFailures).toBeUndefined();
    expect(mocks.standings).toHaveBeenCalledWith({ data: { league_id: LEAGUE_ID } });

    mocks.standings.mockClear();
    mocks.listLeagues.mockResolvedValue(makeLeagueList([makeLeagueDto()]));
    const idle = await loadShown();
    expect(idle.standings).toBeNull();
    expect(mocks.standings).not.toHaveBeenCalled();
  });

  it('lets every part but the list fail on its own', async () => {
    for (const read of [mocks.chrome, mocks.positions, mocks.standings, mocks.context])
      read.mockRejectedValue(new Error('LEAGUE_UNAVAILABLE'));
    const data = await loadShown();
    expect(data).toMatchObject({
      communities: null,
      unread: null,
      positions: [],
      standings: null,
      viewer: null,
      viewerId: 'me'
    });
    expect(data.list.leagues).toHaveLength(1);
    expect(data.readFailures).toContain('standings+viewerId');
  });

  it('fails the page when the list cannot be read', async () => {
    mocks.listLeagues.mockRejectedValue(new Error('LEAGUE_UNAVAILABLE'));
    await expect(loadLeaguesTab(LEAGUE_COMMUNITY_ID)).rejects.toThrow('LEAGUE_UNAVAILABLE');
  });
});
