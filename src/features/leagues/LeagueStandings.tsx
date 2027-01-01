import * as stylex from '@stylexjs/stylex';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { TextButton } from '../../components/ui/TextLink/TextLink';
import { formatSetDifference } from './league-numbers';
import { styles } from './league-page.styles';
import type { LeagueStandingEntry, LeagueStandingsResult } from './league-standings-contracts';
import { isSharedPlace, LeagueFullStandings } from './LeagueFullStandings';
import { StandingsTable, type StandingsTableRow } from './StandingsTable';

const SHOWN_ROWS = 6;

function useRows(standings: LeagueStandingsResult, viewerId: string | null): StandingsTableRow[] {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  const counted = (key: 'wins' | 'losses' | 'draws', count: number) =>
    t(`leagues.standings.${key}Spoken`, { count, formattedCount: number.format(count) });
  const { entries, source } = standings;
  const note = (entry: LeagueStandingEntry) => {
    if (entry.award_eligible) return undefined;
    return source === 'final'
      ? t('leagues.final.didNotQualify')
      : t('leagues.page.toQualify', { count: entry.matches_remaining });
  };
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
      note: note(entry),
      self,
      played: number.format(entry.matches),
      record: `${number.format(entry.wins)}–${number.format(entry.losses)}–${number.format(entry.draws)}`,
      recordLabel: t('leagues.standings.recordSpoken', {
        wins: counted('wins', entry.wins),
        losses: counted('losses', entry.losses),
        draws: counted('draws', entry.draws)
      }),
      sets: formatSetDifference(i18n.language, entry.set_differential)
    };
  });
}

/** The table, live or final, with every statistic behind "All stats" and the ranking rule under it. */
export function LeagueStandings({
  standings,
  viewerId
}: {
  standings: LeagueStandingsResult;
  viewerId: string | null;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const fullId = useId();
  const rows = useRows(standings, viewerId);
  const minimum = standings.minimum_matches_for_final_award;
  const final = standings.source === 'final';
  return (
    <section aria-labelledby="league-standings-heading" {...stylex.props(styles.section)}>
      <SectionHeader
        level={2}
        id="league-standings-heading"
        title={t(final ? 'leagues.standings.finalTitle' : 'leagues.standings.title')}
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
        {final
          ? ` ${t('leagues.final.awardNeeded', { count: minimum })}`
          : minimum > 1 && ` ${t('leagues.page.qualify', { count: minimum })}`}
      </p>
    </section>
  );
}

/** The standings reader failed or answered for another League state: say so, never guess. */
export function LeagueStandingsUnavailable({
  message,
  busy,
  onRetry
}: {
  message: string;
  busy: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="league-standings-heading" {...stylex.props(styles.section)}>
      <h2 id="league-standings-heading" {...stylex.props(styles.sectionTitle)}>
        {t('leagues.standings.title')}
      </h2>
      <p role="alert" {...stylex.props(styles.error)}>
        {message}
      </p>
      <Button variant="secondary" busy={busy} onClick={onRetry}>
        {t('leagues.standings.retry')}
      </Button>
    </section>
  );
}

/** A close just happened: the live table is gone, the final is still loading. */
export function LeagueStandingsRefreshing() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="league-standings-heading" {...stylex.props(styles.section)}>
      <h2 id="league-standings-heading" {...stylex.props(styles.sectionTitle)}>
        {t('leagues.standings.title')}
      </h2>
      <output {...stylex.props(styles.rule)}>{t('leagues.standings.refreshing')}</output>
    </section>
  );
}
