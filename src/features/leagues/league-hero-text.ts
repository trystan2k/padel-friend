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

/** "3 Aug" for an instant on the League's calendar, with the year when it is not this one. */
export function useShortDay() {
  const daysOf = useSeasonDays();
  return (iso: string, timeZone: CommunityTimezone, asOf: string) =>
    daysOf(todayInZone(timeZone, new Date(asOf)), todayInZone(timeZone, new Date(iso)))[0]!;
}

/** "3 Aug, 10:12", with the year when it is not this one. */
export function useShortInstant() {
  const { i18n } = useTranslation();
  return (iso: string, timeZone: CommunityTimezone, asOf: string) => {
    const instant = new Date(iso);
    const year =
      todayInZone(timeZone, instant).slice(0, 4) !==
      todayInZone(timeZone, new Date(asOf)).slice(0, 4);
    return new Intl.DateTimeFormat(i18n.language, {
      day: 'numeric',
      month: 'short',
      ...(year && { year: 'numeric' }),
      hour: '2-digit',
      minute: '2-digit',
      timeZone
    }).format(instant);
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

const DAY = 86_400_000;

/**
 * For an Active League: the day it started ("Fri 2 Aug") and, without an end date, how long it has
 * run as the figure of `SeasonHero`.
 */
export function useSeasonSoFar() {
  const { t, i18n } = useTranslation();
  return (period: Period, now: Date) => {
    const today = todayInZone(period.timezone, now);
    const start = new Date(`${period.start_date}T00:00:00Z`);
    const days = Math.max(1, (Date.parse(`${today}T00:00:00Z`) - start.getTime()) / DAY + 1);
    const weeks = days >= 14;
    const count = weeks ? Math.floor(days / 7) : days;
    return {
      started: new Intl.DateTimeFormat(i18n.language, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(period.start_date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
        timeZone: 'UTC'
      }).format(start),
      hero: {
        figure: String(count),
        label: t(weeks ? 'leagues.season.weeksSoFar' : 'leagues.season.daysSoFar', { count }),
        detail: t('leagues.season.noEnd')
      }
    };
  };
}

/** "Today at 19:00" in a sentence, "Today, 19:00" in a row, on the calendar of the match. */
export function useMatchTime() {
  const { t, i18n } = useTranslation();
  return (match: { starts_at: string; timezone: string }, now: Date, style: 'sentence' | 'row') => {
    const { timezone: timeZone } = match;
    const dayOf = (instant: Date) =>
      Date.parse(
        new Intl.DateTimeFormat('en-CA', {
          timeZone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        }).format(instant)
      );
    const start = new Date(match.starts_at);
    const ahead = (dayOf(start) - dayOf(now)) / DAY;
    const day =
      ahead === 0
        ? t('leagues.page.today')
        : ahead === 1
          ? t('leagues.page.tomorrow')
          : new Intl.DateTimeFormat(i18n.language, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              timeZone
            }).format(start);
    const time = new Intl.DateTimeFormat(i18n.language, {
      hour: 'numeric',
      minute: '2-digit',
      timeZone
    }).format(start);
    return t(style === 'row' ? 'leagues.page.rowTime' : 'leagues.page.sentenceTime', { day, time });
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
