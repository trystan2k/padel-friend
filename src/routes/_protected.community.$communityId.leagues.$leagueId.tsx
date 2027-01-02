import { trackReads } from '../lib/read-failures';
import { createFileRoute } from '@tanstack/react-router';
import { LeagueDetailPage } from '../features/leagues/LeagueDetailPage';
import {
  LeagueLoading,
  LeagueRefused,
  LeagueRouteError
} from '../features/leagues/LeagueRouteStates';
import { leagueErrorCode, leagueRefusal } from '../features/leagues/league-errors';
import {
  getLeague,
  getLeagueStandings,
  getLeagueStandingsAudit,
  getLeagueViewer,
  getLeagueViewerContext,
  listLeagueStandingsVersions
} from '../features/leagues/league.functions';

const UNKNOWN_VERSION = ['LEAGUE_STANDINGS_VERSION_NOT_FOUND', 'LEAGUE_STANDINGS_VERSION_INVALID'];
/** The largest version the database can hold: asking for more would fail instead of not finding. */
const LAST_VERSION = 2_147_483_647;

export const Route = createFileRoute('/_protected/community/$communityId/leagues/$leagueId')({
  /** `version` selects one published final of a closed League; anything else means the latest. */
  validateSearch: (search: Record<string, unknown>): { version?: number } => {
    const raw = search.version;
    // `Number(true)` is 1 and `Number([2])` is 2: only text and numbers can name a version.
    const version = typeof raw === 'string' || typeof raw === 'number' ? Number(raw) : Number.NaN;
    return Number.isInteger(version) && version >= 1 ? { version } : {};
  },
  loaderDeps: ({ search }) => ({ version: search.version }),
  loader: async ({ params, deps }) => {
    const detail = await getLeague({ data: { league_id: params.leagueId } }).catch(leagueRefusal);
    if ('refused' in detail) return detail;
    const { league } = detail;
    // Standings, history and audit are supplementary: an unavailable reader must not hide the
    // League itself; the page shows a translated unavailable state with a retry instead.
    const reads = trackReads();
    const readStandings = (version: number | null) =>
      getLeagueStandings({ data: { league_id: params.leagueId, standings_version: version } });
    // A version the address made up shows the current table, and says so.
    let unknownVersion = (deps.version ?? 0) > LAST_VERSION;
    const version = unknownVersion ? null : (deps.version ?? null);
    const requested = readStandings(version).catch((error: unknown) => {
      if (deps.version === undefined || !UNKNOWN_VERSION.includes(leagueErrorCode(error)))
        throw error;
      unknownVersion = true;
      return readStandings(null);
    });
    const standings = await requested.then(
      (value) => ({ value, error: null }),
      (error: unknown) => {
        reads.caught(error, 'standings', 'standingsError');
        return { value: null, error: leagueErrorCode(error) };
      }
    );
    const closed = league.status === 'closed';
    const [versions, audit, self, viewer] = await Promise.all([
      closed
        ? reads.read(
            listLeagueStandingsVersions({
              data: { league_id: params.leagueId, before_version: null }
            }),
            null,
            'versions'
          )
        : null,
      // Only owner/Admin viewers request the audit, so a failure here is an error to retry, never
      // "not allowed": non-managers never reach this branch and show no audit section at all.
      closed && league.can_manage
        ? getLeagueStandingsAudit({ data: { league_id: params.leagueId } }).then(
            (value) => ({ value, failed: false }),
            (error: unknown) => {
              reads.caught(error, 'audit', 'auditFailed');
              return { value: null, failed: true };
            }
          )
        : { value: null, failed: false },
      reads.read(getLeagueViewer(), null, 'viewerId'),
      // The next match and waiting results of an Active League, own places of a closed one.
      closed || league.status === 'active'
        ? reads.read(
            getLeagueViewerContext({ data: { league_id: params.leagueId } }),
            null,
            'viewer'
          )
        : null
    ]);
    // The sentence on top needs the table and who is reading it: both are kept or replaced together.
    reads.tie(['standings'], ['viewerId']);
    reads.tie(['viewerId'], ['standings']);
    return reads.done({
      detail,
      standings: standings.value,
      standingsError: standings.error,
      unknownVersion,
      versions,
      audit: audit.value,
      auditFailed: audit.failed,
      viewerId: self?.user_id ?? null,
      viewer,
      // The server's instant on first load, so the browser draws the same season.
      asOf: new Date().toISOString()
    });
  },
  pendingComponent: LeagueLoading,
  errorComponent: LeagueRouteError,
  component: () => {
    const loaded = Route.useLoaderData();
    if ('refused' in loaded) return <LeagueRefused code={loaded.refused} />;
    const {
      detail,
      standings,
      standingsError,
      unknownVersion,
      versions,
      audit,
      auditFailed,
      viewerId,
      viewer,
      asOf
    } = loaded;
    return (
      <LeagueDetailPage
        data={detail}
        standings={standings}
        standingsError={standingsError}
        unknownVersion={unknownVersion}
        versions={versions}
        audit={audit}
        auditFailed={auditFailed}
        viewerId={viewerId}
        viewer={viewer}
        asOf={asOf}
      />
    );
  }
});
