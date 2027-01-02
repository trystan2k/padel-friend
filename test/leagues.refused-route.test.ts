import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LEAGUE_COMMUNITY_ID, LEAGUE_ID } from './helpers/league-dto-fixtures';

const mocks = vi.hoisted(() => ({
  listLeagues: vi.fn<() => Promise<unknown>>(),
  getLeague: vi.fn<() => Promise<unknown>>(),
  other: vi.fn<() => Promise<unknown>>()
}));
vi.mock('../src/features/leagues/league.functions', () => ({
  listLeagues: mocks.listLeagues,
  getLeague: mocks.getLeague,
  getMyLeaguePositions: mocks.other,
  getLeagueStandings: mocks.other,
  getLeagueStandingsAudit: mocks.other,
  listLeagueStandingsVersions: mocks.other,
  getLeagueViewer: mocks.other,
  getLeagueViewerContext: mocks.other
}));
vi.mock('../src/features/matches/matches-chrome.functions', () => ({
  getMatchesChrome: mocks.other
}));

import { Route as Detail } from '../src/routes/_protected.community.$communityId.leagues.$leagueId';
import { Route as Create } from '../src/routes/_protected.community.$communityId.leagues.create';
import { Route as List } from '../src/routes/_protected.community.$communityId.leagues.index';

const context = { params: { communityId: LEAGUE_COMMUNITY_ID, leagueId: LEAGUE_ID }, deps: {} };

function load(route: { options: object }): Promise<unknown> {
  const loader: unknown = Reflect.get(route.options, 'loader');
  if (typeof loader !== 'function') throw new Error('Missing loader');
  return Promise.resolve(loader(context));
}

// A thrown loader error makes the server answer 500; a refusal is an answer, so it is data.
describe.each([
  ['list', List],
  ['detail', Detail],
  ['create', Create]
])('League %s route for a refused reader', (_, route) => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.other.mockResolvedValue(null);
  });

  const refuse = (code: string) => {
    mocks.listLeagues.mockRejectedValue(new Error(code));
    mocks.getLeague.mockRejectedValue(new Error(code));
  };

  it.each(['LEAGUE_FORBIDDEN', 'LEAGUE_NOT_FOUND'])(
    'answers %s with the refusal and nothing else',
    async (code) => {
      refuse(code);
      await expect(load(route)).resolves.toEqual({ refused: code });
    }
  );

  it('still fails when the read itself fails', async () => {
    refuse('LEAGUE_UNAVAILABLE');
    await expect(load(route)).rejects.toThrow('LEAGUE_UNAVAILABLE');
  });
});
