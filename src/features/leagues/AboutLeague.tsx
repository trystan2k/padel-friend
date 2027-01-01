import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { Disclosure } from '../../components/ui/Disclosure/Disclosure';
import { FactRows } from '../../components/ui/FactRows/FactRows';
import type { LeagueDetailCommunityDto, LeagueDto } from './league-contracts';
import { todayInZone } from './league-form';
import { useSeasonDays, useShortInstant } from './league-hero-text';
import { styles } from './league-page.styles';

/** Frame fr9le: what the League is, closed until asked for. */
export function AboutLeague({
  league,
  community,
  asOf,
  published,
  cutoff
}: {
  league: LeagueDto;
  community: LeagueDetailCommunityDto;
  asOf: string;
  /** Closed League: when the table on screen was published, and the last instant it counts. */
  published?: string;
  cutoff?: string;
}) {
  const { t } = useTranslation();
  const daysOf = useSeasonDays();
  const instant = useShortInstant();
  const when = (iso: string) => instant(iso, league.timezone, asOf);
  const closed = league.closed_at && league.closed_reason;
  const lastDay =
    league.end_date ?? (closed ? todayInZone(league.timezone, new Date(league.closed_at!)) : null);
  const today = todayInZone(league.timezone, new Date(asOf));
  const [start = '', end] = daysOf(today, league.start_date, ...(lastDay ? [lastDay] : []));
  return (
    <Disclosure title={t('leagues.about.title')}>
      <div {...stylex.props(styles.about)}>
        {league.description && <p {...stylex.props(styles.description)}>{league.description}</p>}
        <FactRows
          rows={[
            { key: 'community', label: t('leagues.about.community'), value: community.name },
            {
              key: 'owner',
              label: t('leagues.detail.owner'),
              value: league.owner_name ?? t('leagues.detail.ownerUnknown')
            },
            {
              key: 'dates',
              label: t('leagues.about.dates'),
              value: end
                ? t('leagues.list.period', { start, end })
                : t('leagues.period.manual', { start })
            },
            { key: 'timezone', label: t('leagues.detail.timezone'), value: league.timezone },
            {
              key: 'minimum',
              label: t('leagues.about.minimum'),
              value: league.minimum_matches_for_final_award
            },
            ...(closed
              ? [
                  {
                    key: 'ended',
                    label: t('leagues.about.ended'),
                    value: t('leagues.about.endedValue', {
                      date: when(league.closed_at!),
                      reason: t(`leagues.detail.closedReason.${league.closed_reason}`)
                    })
                  }
                ]
              : [])
          ]}
        />
        <p {...stylex.props(styles.rule)}>{t('leagues.about.tieRule')}</p>
        {published && (
          <p {...stylex.props(styles.rule)}>
            {t('leagues.about.published', { date: when(published) })}
            {cutoff && ` ${t('leagues.about.cutoff', { date: when(cutoff) })}`}
          </p>
        )}
      </div>
    </Disclosure>
  );
}
