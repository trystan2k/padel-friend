import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useId, useState, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { TextButton } from '../../components/ui/TextLink/TextLink';
import { AboutLeague } from './AboutLeague';
import type {
  LeagueDetailResult,
  LeagueDto,
  LeagueErrorCode,
  LeagueNextMatch,
  LeagueViewerContext
} from './league-contracts';
import { leagueHeadline } from './league-headline';
import { useHeadline, useMatchTime, useSeason, useSeasonSoFar } from './league-hero-text';
import { styles } from './league-page.styles';
import type { LeagueStandingEntry, LeagueStandingsResult } from './league-standings-contracts';
import { isSharedPlace, LeagueFullStandings } from './LeagueFullStandings';
import { LeaguePageFrame } from './LeaguePageFrame';
import { LeagueStandingsRefreshing, LeagueStandingsUnavailable } from './LeagueStandings';
import { SeasonHero } from './SeasonHero';
import { StandingsTable, type StandingsTableRow } from './StandingsTable';
import type { LeagueFeedback } from './use-league-commands';

const SHOWN_ROWS = 6;

function useRows(entries: LeagueStandingEntry[], viewerId: string | null): StandingsTableRow[] {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  const signed = new Intl.NumberFormat(i18n.language, { signDisplay: 'exceptZero' });
  const counted = (key: 'wins' | 'losses' | 'draws', count: number) =>
    t(`leagues.standings.${key}Spoken`, { count, formattedCount: number.format(count) });
  return entries.map((entry) => {
    const self = entry.user_id === viewerId;
    const name = entry.display_name;
    return {
      id: entry.user_id,
      place: number.format(entry.position),
      sharedLabel: isSharedPlace(entries, entry)
        ? t('leagues.standings.sharedPosition', { position: entry.position })
        : undefined,
      name: self ? t('leagues.page.self', { name: name ?? t('player.formerPlayer') }) : name,
      tag: entry.is_provisional ? t('player.provisional.badge') : undefined,
      note: entry.award_eligible
        ? undefined
        : t('leagues.page.toQualify', { count: entry.matches_remaining }),
      self,
      played: number.format(entry.matches),
      record: `${number.format(entry.wins)}–${number.format(entry.losses)}–${number.format(entry.draws)}`,
      recordLabel: t('leagues.standings.recordSpoken', {
        wins: counted('wins', entry.wins),
        losses: counted('losses', entry.losses),
        draws: counted('draws', entry.draws)
      }),
      sets: signed.format(entry.set_differential)
    };
  });
}

/** The table, with every statistic behind "All stats". */
function Standings({
  standings,
  viewerId
}: {
  standings: LeagueStandingsResult;
  viewerId: string | null;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const fullId = useId();
  const rows = useRows(standings.entries, viewerId);
  const minimum = standings.minimum_matches_for_final_award;
  return (
    <section aria-labelledby="league-standings-heading" {...stylex.props(styles.section)}>
      <SectionHeader
        level={2}
        id="league-standings-heading"
        title={t('leagues.standings.title')}
        link={
          <TextButton aria-expanded={all} aria-controls={fullId} onClick={() => setAll(!all)}>
            {t(all ? 'leagues.page.fewerStats' : 'leagues.page.allStats')}
          </TextButton>
        }
      />
      <div id={fullId}>
        {all ? (
          <LeagueFullStandings standings={standings} viewerId={viewerId} />
        ) : (
          <StandingsTable
            aria-labelledby="league-standings-heading"
            rows={rows}
            limit={{
              rows: SHOWN_ROWS,
              showAllLabel: t('leagues.page.showAll', { count: rows.length })
            }}
            labels={{
              place: { short: '#', full: t('leagues.standings.position') },
              player: t('leagues.standings.player'),
              played: {
                short: t('leagues.page.playedShort'),
                full: t('leagues.counters.matches')
              },
              record: {
                short: t('leagues.standings.record'),
                full: t('leagues.standings.recordLabel')
              },
              sets: {
                short: t('leagues.page.setsShort'),
                full: t('leagues.counters.setDifferential')
              },
              formerPlayer: t('player.formerPlayer')
            }}
          />
        )}
      </div>
      <p {...stylex.props(styles.rule)}>
        {t('leagues.page.rule')}
        {minimum > 1 && ` ${t('leagues.page.qualify', { count: minimum })}`}
      </p>
    </section>
  );
}

function NextMatchRow({ match, asOf }: { match: LeagueNextMatch; asOf: string }) {
  const { t } = useTranslation();
  const timeOf = useMatchTime();
  return (
    <ListCard>
      <ListRow
        icon="swords"
        tone="green"
        title={t('leagues.page.nextMatch')}
        meta={`${timeOf(match, new Date(asOf), 'row')} · ${match.venue_name}`}
        render={<Link to="/matches/$eventId" params={{ eventId: match.event_id }} />}
      />
    </ListCard>
  );
}

/**
 * Frames ywfn7, DGxOS and F9: an Active League. The sentence on top says how the viewer stands and
 * is never read from anything but the table on screen.
 */
export function LeagueActivePage({
  data,
  league,
  standings,
  standingsError,
  viewer,
  viewerId,
  asOf,
  action,
  headingRef,
  feedback,
  reloading,
  retrying,
  onRetry
}: {
  data: LeagueDetailResult;
  league: LeagueDto;
  /** Null when the standings reader failed (see `standingsError`): the page stays usable. */
  standings: LeagueStandingsResult | null;
  standingsError: LeagueErrorCode | null;
  viewer: LeagueViewerContext | null;
  viewerId: string | null;
  /** The server's instant, so server and browser agree on "today". */
  asOf: string;
  action?: ReactNode;
  headingRef: Ref<HTMLHeadingElement>;
  feedback: LeagueFeedback;
  reloading: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const headlineOf = useHeadline();
  const seasonOf = useSeason();
  const soFarOf = useSeasonSoFar();
  const timeOf = useMatchTime();
  const { community } = data;
  const former = data.access_mode === 'former_participant';
  const now = new Date(asOf);

  // A table that describes another state of the League is never shown.
  const table = standings?.status === league.status ? standings : null;
  const entries = table?.entries ?? [];
  const noResults = table !== null && entries.every((entry) => entry.matches === 0);
  const nextMatch = viewer?.next_match ?? null;
  const own = entries.find((entry) => entry.user_id === viewerId);
  const headline =
    table && !noResults && viewerId !== null
      ? leagueHeadline({ entries, userId: viewerId, nextMatch })
      : null;
  // Beside a heading about the next match, the hero says how things stand today.
  const standing =
    headline?.kind === 'beat'
      ? leagueHeadline({ entries, userId: viewerId!, nextMatch: null })
      : headline;
  const words = headline && headlineOf(headline, own?.position, entries.length);
  const heading = noResults
    ? t('leagues.page.everyoneZero')
    : !words || headline.kind === 'not_in_league'
      ? league.name
      : headline.kind === 'first_match'
        ? words.label
        : words.detail!;

  const subtitle = () => {
    if (!table) return undefined;
    if (noResults) return t('leagues.headline.noResults');
    if (headline?.kind === 'beat' && nextMatch)
      return t('leagues.page.matchSentence', { when: timeOf(nextMatch, now, 'sentence') });
    const date = soFarOf(league, now).started;
    if (headline?.kind === 'not_in_league') {
      return league.end_date
        ? t('leagues.page.started', { date })
        : t('leagues.page.startedNoRow', {
            start: t('leagues.page.playersStarted', { count: entries.length, date }),
            noRow: t('leagues.standings.empty.notParticipant')
          });
    }
    return t('leagues.page.playersStarted', { count: entries.length, date });
  };

  const hero = () => {
    const season = seasonOf(league, now);
    if (noResults)
      return {
        figure: '0',
        label: t('leagues.page.matchesPlayed'),
        detail: t('leagues.page.qualifyHero', {
          count: table.minimum_matches_for_final_award
        }),
        season
      };
    // Without an end date the card counts the season instead of drawing it.
    if (league.end_date === null) return soFarOf(league, now).hero;
    if (!table || !standing) return { season };
    if (standing.kind === 'first_match')
      return {
        figure: String(entries.length),
        label: t('leagues.headline.players', { count: entries.length }),
        season
      };
    const place = headlineOf(standing, own?.position, entries.length);
    return {
      ...place,
      detail: place.detail === heading ? undefined : place.detail,
      season
    };
  };

  return (
    <LeaguePageFrame
      data={data}
      name={league.name}
      action={action}
      heading={heading}
      body={subtitle()}
      headingRef={headingRef}
      feedback={feedback}
    >
      <SeasonHero {...hero()} />
      {nextMatch && <NextMatchRow match={nextMatch} asOf={asOf} />}
      {standings === null ? (
        <LeagueStandingsUnavailable
          message={t(`leagues.errors.${standingsError ?? 'LEAGUE_UNAVAILABLE'}`)}
          busy={retrying}
          onRetry={onRetry}
        />
      ) : !table ? (
        reloading ? (
          <LeagueStandingsRefreshing />
        ) : (
          <LeagueStandingsUnavailable
            message={t('leagues.errors.LEAGUE_UNAVAILABLE')}
            busy={retrying}
            onRetry={onRetry}
          />
        )
      ) : noResults ? (
        <EmptyState
          icon="swords"
          title={t('leagues.page.noResultsTitle')}
          body={t(former ? 'leagues.page.noResultsReadOnly' : 'leagues.page.noResultsBody')}
          actions={
            former
              ? undefined
              : [
                  <ButtonLink
                    key="create"
                    to="/matches/create"
                    search={{ communityId: community.id }}
                    variant="secondary"
                    size="md"
                  >
                    {t('leagues.page.createMatch')}
                  </ButtonLink>,
                  <ButtonLink key="find" to="/matches" size="md">
                    {t('leagues.page.findMatch')}
                  </ButtonLink>
                ]
          }
        />
      ) : (
        <Standings standings={table} viewerId={viewerId} />
      )}
      {!former && (
        <ListCard>
          <ListRow
            icon="chart-column"
            title={t('leagues.page.statsTitle')}
            meta={t('leagues.page.statsMeta')}
            render={
              <Link
                to="/community/$communityId/statistics"
                params={{ communityId: community.id }}
                search={{ leagueId: league.id }}
              />
            }
          />
        </ListCard>
      )}
      <AboutLeague league={league} community={community} asOf={asOf} />
    </LeaguePageFrame>
  );
}
