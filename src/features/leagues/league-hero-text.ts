import { useTranslation } from 'react-i18next';
import type { CommunityTimezone } from '../community/community-settings';
import { firstName } from '../../lib/first-name';
import { todayInZone } from './league-form';
import type { LeagueHeadline } from './league-headline';
import { seasonProgress } from './season-progress';

type Period = {
  start_date: string;
  end_date: string | null;
  timezone: CommunityTimezone;
};

/**
 * "1 Aug" and "20 Dec"; both carry the year when the two days are not both in the current one.
 * `today` and the days are calendar days (`YYYY-MM-DD`).
 */
export function useSeasonDays() {
  const { i18n } = useTranslation();
  return (today: string, ...days: string[]) => {
    const year = days.some((day) => day.slice(0, 4) !== today.slice(0, 4));
    const format = new Intl.DateTimeFormat(i18n.language, {
      day: 'numeric',
      month: 'short',
      ...(year && { year: 'numeric' }),
      timeZone: 'UTC'
    });
    return days.map((day) => format.format(new Date(`${day}T00:00:00Z`)));
  };
}

/** The season bar of `SeasonHero` for an active League. */
export function useSeason() {
  const { t } = useTranslation();
  const daysOf = useSeasonDays();
  return (period: Period, now: Date) => {
    const today = todayInZone(period.timezone, now);
    const { start_date: startsOn, end_date: endsOn, timezone } = period;
    if (endsOn === null) {
      const [date] = daysOf(today, startsOn);
      return { start: t('leagues.season.started', { date }) };
    }
    const [start = '', end = ''] = daysOf(today, startsOn, endsOn);
    const { progress, daysLeft } = seasonProgress({ startsOn, endsOn, timezone }, now);
    const left =
      daysLeft === 0
        ? t('leagues.season.lastDay')
        : daysLeft < 14
          ? t('leagues.season.daysLeft', { count: daysLeft })
          : t('leagues.season.weeksLeft', { count: Math.floor(daysLeft / 7) });
    return {
      start,
      end,
      left,
      progress,
      summary: t('leagues.season.summary', { start, end, left })
    };
  };
}

/** The figure, label and detail of `SeasonHero` for the viewer of a live table. */
export function useHeadline() {
  const { t } = useTranslation();
  const nameOf = (name: string | null) => (name ? firstName(name) : t('leagues.headline.unnamed'));
  return (headline: LeagueHeadline, place: number | undefined, players: number) => {
    if (headline.kind === 'not_in_league')
      return {
        figure: String(players),
        label: t('leagues.headline.players', { count: players }),
        detail: t('leagues.standings.empty.notParticipant')
      };
    if (headline.kind === 'no_results' || headline.kind === 'first_match')
      return {
        label: t('leagues.headline.firstMatch'),
        detail: headline.kind === 'no_results' ? t('leagues.headline.noResults') : undefined
      };
    const detail =
      headline.kind === 'shares_lead'
        ? t('leagues.headline.sharesLead')
        : headline.kind === 'leads'
          ? headline.wins > 0
            ? t('leagues.headline.leads', { count: headline.wins })
            : t('leagues.headline.leadsTie')
          : headline.kind === 'beat'
            ? t(
                `leagues.headline.${headline.leads ? 'beatToLead' : 'beatToPass'}${headline.anyWin ? '' : 'Straight'}`,
                { name: nameOf(headline.name) }
              )
            : headline.wins > 0
              ? t('leagues.headline.behind', { count: headline.wins, name: nameOf(headline.name) })
              : t('leagues.headline.level', { name: nameOf(headline.name) });
    return {
      figure: t('leagues.headline.figure', { place }),
      label: t('leagues.headline.ofPlayers', { count: players }),
      detail
    };
  };
}
