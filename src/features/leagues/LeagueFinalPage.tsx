import { useRouter } from '@tanstack/react-router';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Notice } from '../../components/ui/Notice/Notice';
import { Button } from '../../components/ui/Button/Button';
import { firstName } from '../../lib/first-name';
import { AboutLeague } from './AboutLeague';
import { finalResult, podiumPlaces } from './final-result';
import type { LeagueDetailResult, LeagueDto, LeagueErrorCode } from './league-contracts';
import type { LeagueViewerContext } from './league-contracts';
import { todayInZone } from './league-form';
import { useSeasonDays } from './league-hero-text';
import type {
  LeagueFinalStandings,
  LeagueStandingEntry,
  LeagueStandingsAuditResult,
  LeagueStandingsResult,
  LeagueStandingsVersionsResult
} from './league-standings-contracts';
import { LeagueAudit } from './LeagueAudit';
import { LeaguePageFrame } from './LeaguePageFrame';
import { LeagueStatsRow } from './LeaguePageParts';
import {
  LeagueStandings,
  LeagueStandingsRefreshing,
  LeagueStandingsUnavailable
} from './LeagueStandings';
import { LeagueStandingsHistory } from './LeagueStandingsHistory';
import { Podium, type PodiumEntry } from './Podium';
import type { LeagueFeedback } from './use-league-commands';

/** Frame DqWxH from one version of the table. */
function usePodium(entries: LeagueStandingEntry[], viewerId: string | null): PodiumEntry[] {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  return podiumPlaces(entries).map(({ entry, place }) => {
    const self = entry.user_id === viewerId;
    const name = entry.display_name;
    return {
      id: entry.user_id,
      place,
      placeText: number.format(place),
      placeLabel: t('leagues.final.podiumPlace', { count: place, ordinal: true }),
      name: self ? t('leagues.final.you') : name ? firstName(name) : t('player.formerPlayer'),
      avatarName: name,
      wins: t('leagues.final.wins', { count: entry.wins }),
      self
    };
  });
}

/** Heading, subtitle and podium of one version, so they can never contradict its table. */
function useOutcome(
  league: LeagueDto,
  table: LeagueFinalStandings | null,
  viewerId: string | null,
  former: boolean,
  asOf: string
) {
  const { t, i18n } = useTranslation();
  const daysOf = useSeasonDays();
  const podium = usePodium(table?.entries ?? [], viewerId);
  if (!table) return { heading: league.name, body: undefined, podium: [], results: false };

  const { entries } = table;
  const results = entries.some((entry) => entry.matches > 0);
  const own = entries.find((entry) => entry.user_id === viewerId);
  const place =
    own && own.matches > 0
      ? t('leagues.list.finishedPlace', { count: own.position, ordinal: true })
      : null;
  const endDay =
    league.end_date ?? todayInZone(league.timezone, new Date(league.closed_at ?? asOf));
  const [start, end] = daysOf(
    todayInZone(league.timezone, new Date(asOf)),
    league.start_date,
    endDay
  );
  const period = t('leagues.list.period', { start, end });

  // A former participant reads their own result first, without the community's podium.
  if (former) return { heading: place ?? title(), body: period, podium: [], results };

  const facts = results ? t('leagues.final.players', { period, count: entries.length }) : period;
  // More than three on the podium draws none.
  const drawn = results && podium.length <= 3 ? podium : [];
  // The viewer's place is said only when the podium does not already show it.
  const first = !results
    ? null
    : place
      ? drawn.some((entry) => entry.self)
        ? null
        : t('leagues.final.finished', { place })
      : own
        ? null
        : t('leagues.standings.empty.notParticipant');
  return {
    heading: title(),
    body: first ? t('leagues.final.subtitle', { first, rest: facts }) : facts,
    podium: drawn,
    results
  };

  function title() {
    // A former participant without a result reads the League's name.
    if (former) return league.name;
    if (!results) return t('leagues.final.noResults', { league: league.name });
    const { winners } = finalResult(entries);
    if (winners.length === 0) return t('leagues.final.noWinner', { league: league.name });
    const names = new Intl.ListFormat(i18n.language).format(
      winners.map(({ display_name }) =>
        display_name ? firstName(display_name) : t('player.formerPlayer')
      )
    );
    return t('leagues.final.won', { names, league: league.name, count: winners.length });
  }
}

/**
 * Frames xbIxj, r9r34, m2gwlx, lHFZp and P0Xm1h: a closed League on one published version of its
 * final table.
 */
export function LeagueFinalPage({
  data,
  league,
  standings,
  standingsError,
  unknownVersion,
  versions,
  audit,
  auditFailed,
  viewer,
  viewerId,
  asOf,
  feedback,
  reloading,
  onRetry,
  headingRef
}: {
  data: LeagueDetailResult;
  league: LeagueDto;
  standings: LeagueStandingsResult | null;
  standingsError: LeagueErrorCode | null;
  /** The address asked for a version that does not exist: the current one is on screen. */
  unknownVersion: boolean;
  versions: LeagueStandingsVersionsResult | null;
  audit: LeagueStandingsAuditResult | null;
  auditFailed: boolean;
  viewer: LeagueViewerContext | null;
  viewerId: string | null;
  asOf: string;
  feedback: LeagueFeedback;
  reloading: boolean;
  onRetry: () => Promise<unknown>;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const former = data.access_mode === 'former_participant';
  // A table that describes another state of the League is never shown, nor labelled final.
  const table =
    standings?.source === 'final' && standings.status === league.status ? standings : null;
  const { heading, body, podium, results } = useOutcome(league, table, viewerId, former, asOf);
  const selectVersion = (version: number | null) =>
    void router.navigate({
      to: '.',
      search: (previous: Record<string, unknown>) => ({
        ...previous,
        version: version ?? undefined
      })
    });

  return (
    <LeaguePageFrame
      data={data}
      name={league.name}
      heading={heading}
      body={body}
      headingRef={headingRef}
      feedback={feedback}
    >
      {table === null ? (
        standings === null ? (
          <LeagueStandingsUnavailable
            message={t(`leagues.errors.${standingsError ?? 'LEAGUE_UNAVAILABLE'}`)}
            onRetry={onRetry}
          />
        ) : reloading ? (
          <LeagueStandingsRefreshing />
        ) : (
          <LeagueStandingsUnavailable
            message={t('leagues.errors.LEAGUE_UNAVAILABLE')}
            onRetry={onRetry}
          />
        )
      ) : (
        <>
          {unknownVersion && (
            <Notice tone="warning" render={<output />}>
              {t('leagues.final.unknownVersion')}
            </Notice>
          )}
          {table.standings_version < table.latest_standings_version && (
            <Notice
              tone="warning"
              actionAtEnd
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    // The button leaves with the older version.
                    headingRef.current?.focus();
                    selectVersion(null);
                  }}
                >
                  {t('leagues.history.viewLatest')}
                </Button>
              }
            >
              {t('leagues.history.olderVersion')}
            </Notice>
          )}
          <Podium entries={podium} />
          <LeagueStandingsHistory
            league={league}
            standings={table}
            versions={versions}
            ownPositions={viewer?.own_positions ?? []}
            asOf={asOf}
            onSelect={selectVersion}
            headingRef={headingRef}
          />
          {results ? (
            <LeagueStandings standings={table} viewerId={viewerId} awardRule={!former} />
          ) : (
            <EmptyState
              icon="trophy"
              title={t('leagues.standings.empty.closedTitle')}
              body={t('leagues.standings.empty.closedBody')}
            />
          )}
        </>
      )}
      {/* Without results there is nothing to count. */}
      {!former && !(table && !results) && (
        <LeagueStatsRow communityId={data.community.id} leagueId={league.id} />
      )}
      {!former && <AboutLeague league={league} asOf={asOf} />}
      {table && (
        <LeagueAudit
          league={league}
          standings={table}
          audit={audit}
          failed={auditFailed}
          asOf={asOf}
        />
      )}
    </LeaguePageFrame>
  );
}
