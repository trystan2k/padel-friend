import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import type { LeagueStandingEntry, LeagueStandingsResult } from './league-standings-contracts';
import { styles } from './league-standings.styles';

const STATS = [
  ['matches', 'leagues.counters.matches'],
  ['wins', 'leagues.counters.wins'],
  ['draws', 'leagues.counters.draws'],
  ['losses', 'leagues.counters.losses'],
  ['sets_won', 'leagues.counters.setsWon'],
  ['sets_lost', 'leagues.counters.setsLost'],
  ['set_differential', 'leagues.counters.setDifferential']
] as const;

/** Award state of one row: threshold-only, never a rank or a champion claim. */
export function useAwardText(standings: LeagueStandingsResult) {
  const { t } = useTranslation();
  return (entry: LeagueStandingEntry): string => {
    if (standings.source === 'final')
      return t(
        entry.award_eligible ? 'leagues.award.finalEligible' : 'leagues.award.finalIneligible'
      );
    return entry.award_eligible
      ? t('leagues.award.eligible')
      : t('leagues.award.remaining', { count: entry.matches_remaining });
  };
}

export const isSharedPlace = (entries: LeagueStandingEntry[], entry: LeagueStandingEntry) =>
  entries.some((other) => other !== entry && other.position === entry.position);

/** Place number plus a visually hidden announcement when the place is shared. */
export function PositionCell({ entry, shared }: { entry: LeagueStandingEntry; shared: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <td {...stylex.props(styles.cell, styles.position)}>
      {new Intl.NumberFormat(i18n.language).format(entry.position)}
      {shared && (
        <span {...stylex.props(styles.hidden)}>
          {t('leagues.standings.sharedPosition', { position: entry.position })}
        </span>
      )}
    </td>
  );
}

export function PlayerLabel({ entry, isOwn }: { entry: LeagueStandingEntry; isOwn: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <span {...stylex.props(styles.playerName)}>
        {entry.display_name ?? t('player.formerPlayer')}
      </span>
      {entry.is_provisional && (
        <span {...stylex.props(styles.tag)}>{t('player.provisional.badge')}</span>
      )}
      {isOwn && <span {...stylex.props(styles.tag)}>{t('leagues.standings.you')}</span>}
    </>
  );
}

/** Every statistic of every player, in a focusable, named scroll region. */
export function LeagueFullStandings({
  standings,
  viewerId
}: {
  standings: LeagueStandingsResult;
  viewerId: string | null;
}) {
  const { t, i18n } = useTranslation();
  const awardText = useAwardText(standings);
  const number = new Intl.NumberFormat(i18n.language);
  const signed = new Intl.NumberFormat(i18n.language, { signDisplay: 'exceptZero' });
  const { entries } = standings;
  return (
    <section
      aria-label={t('leagues.standings.tableLabel')}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard reachable
      tabIndex={0}
      {...stylex.props(styles.scroll)}
    >
      <table {...stylex.props(styles.table)}>
        <thead>
          <tr>
            <th scope="col" {...stylex.props(styles.headCell)}>
              {t('leagues.standings.position')}
            </th>
            <th scope="col" {...stylex.props(styles.headCell, styles.playerCell)}>
              {t('leagues.standings.player')}
            </th>
            {STATS.map(([key, label]) => (
              <th key={key} scope="col" {...stylex.props(styles.headCell)}>
                {t(label)}
              </th>
            ))}
            <th scope="col" {...stylex.props(styles.headCell)}>
              {t('leagues.standings.award')}
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const isOwn = entry.user_id === viewerId;
            return (
              <tr
                key={entry.user_id}
                aria-current={isOwn ? 'true' : undefined}
                {...stylex.props(isOwn && styles.ownRow)}
              >
                <PositionCell entry={entry} shared={isSharedPlace(entries, entry)} />
                <th scope="row" {...stylex.props(styles.cell, styles.playerCell)}>
                  <PlayerLabel entry={entry} isOwn={isOwn} />
                </th>
                {STATS.map(([key]) => (
                  <td key={key} {...stylex.props(styles.cell)}>
                    {key === 'set_differential'
                      ? signed.format(entry[key])
                      : number.format(entry[key])}
                  </td>
                ))}
                <td {...stylex.props(styles.cell)}>{awardText(entry)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
