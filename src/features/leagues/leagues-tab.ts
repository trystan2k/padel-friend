import { trackReads } from '../../lib/read-failures';
import { getMatchesChrome } from '../matches/matches-chrome.functions';
import { leagueRefusal, type LeagueRefusal } from './league-errors';
import {
  getLeagueStandings,
  getLeagueViewer,
  getLeagueViewerContext,
  getMyLeaguePositions,
  listLeagues
} from './league.functions';

/**
 * The Leagues tab. Only the League list can fail the page: the header, the finishing places and
 * everything about the active League each fail alone. A refused reader gets the refusal only.
 */
export async function loadLeaguesTab(communityId: string) {
  const reads = trackReads();
  const [list, chrome, positions] = await Promise.all([
    listLeagues({ data: { community_id: communityId } }).catch(leagueRefusal),
    // The picker and the unread count, in the switcher order of the other tabs.
    reads.read(getMatchesChrome({ data: { community_id: null } }), null, 'communities', 'unread'),
    reads.read(getMyLeaguePositions({ data: { community_id: communityId } }), [], 'positions')
  ]);
  if ('refused' in list) return list;
  const communities = chrome?.communities ?? null;
  const unread = chrome?.unread ?? null;
  reads.mark(chrome !== null && communities === null, 'communities');
  reads.mark(chrome !== null && unread === null, 'unread');
  // The active League always comes with the first page.
  const active = list.leagues.find((league) => league.status === 'active');
  const data = { league_id: active?.id ?? '' };
  const [standings, viewer, viewerId] = active
    ? await Promise.all([
        reads.read(getLeagueStandings({ data }), null, 'standings'),
        reads.read(getLeagueViewerContext({ data }), null, 'viewer'),
        reads.read(
          getLeagueViewer().then(({ user_id }) => user_id),
          null,
          'viewerId'
        )
      ])
    : [null, null, null];
  // A place needs the table and who is reading it: both are kept or replaced together.
  reads.tie(['standings'], ['viewerId']);
  reads.tie(['viewerId'], ['standings']);
  return reads.done({
    list,
    communities,
    my_communities: chrome?.my_communities ?? null,
    unread,
    positions,
    standings,
    viewer,
    viewerId,
    // The server's instant on first load, so the browser draws the same season.
    asOf: new Date().toISOString()
  });
}

export type LeaguesTabData = Exclude<Awaited<ReturnType<typeof loadLeaguesTab>>, LeagueRefusal>;
