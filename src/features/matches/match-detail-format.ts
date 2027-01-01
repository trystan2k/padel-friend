/**
 * Match detail's dates, in the match's zone. Every "now" is the server's `as_of`, so server render
 * and hydration produce the same text. Words that need a sentence stay with the caller's copy.
 */
import { dayNumber, startTime, zoneName } from '../home/home-format';

const MINUTE_MS = 60_000;
/** From this hour of the match's day, "today" reads "tonight". */
const EVENING_HOUR = 18;

/** "Sat, Sep 28". */
export function matchDate(instant: string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone
  }).format(new Date(instant));
}

const daysAhead = (asOf: string, instant: string, timeZone: string) =>
  dayNumber(instant, timeZone) - dayNumber(asOf, timeZone);

/** "Tomorrow, Sat, Sep 28"; "Today, …"; otherwise the date alone. */
export function matchDay(asOf: string, startsAt: string, locale: string, timeZone: string): string {
  const date = matchDate(startsAt, locale, timeZone);
  const days = daysAhead(asOf, startsAt, timeZone);
  if (days !== 0 && days !== 1) return date;
  const word = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
  return `${word.charAt(0).toLocaleUpperCase(locale)}${word.slice(1)}, ${date}`;
}

/** For a started match: null means it started today. */
export function startedDay(
  asOf: string,
  startsAt: string,
  locale: string,
  timeZone: string
): string | null {
  return daysAhead(asOf, startsAt, timeZone) === 0 ? null : matchDate(startsAt, locale, timeZone);
}

/**
 * "25 min ago", from the server's `as_of`. With `justNow`, less than a minute reads as that
 * instead of "this minute".
 */
export function sentAgo(language: string, sentAt: string, asOf: string, justNow?: string): string {
  const formatter = new Intl.RelativeTimeFormat(language, { numeric: 'auto', style: 'short' });
  const minutes = Math.min(0, Math.round((Date.parse(sentAt) - Date.parse(asOf)) / MINUTE_MS));
  if (minutes === 0 && justNow !== undefined) return justNow;
  if (minutes > -60) return formatter.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours > -24) return formatter.format(hours, 'hour');
  return formatter.format(Math.round(hours / 24), 'day');
}

/** The time of "Until 12:00"; null without a duration. */
export function endTime(
  startsAt: string,
  durationMinutes: number | null,
  locale: string,
  timeZone: string
): string | null {
  if (durationMinutes === null) return null;
  const end = new Date(Date.parse(startsAt) + durationMinutes * MINUTE_MS);
  return startTime(end.toISOString(), locale, timeZone);
}

export type ClosingDay =
  | { day: 'today' | 'tonight' | 'tomorrow'; time: string }
  | { day: 'date'; date: string; time: string };

export function closingDay(
  asOf: string,
  cutoff: string,
  locale: string,
  timeZone: string
): ClosingDay {
  const time = startTime(cutoff, locale, timeZone);
  const days = daysAhead(asOf, cutoff, timeZone);
  if (days === 1) return { day: 'tomorrow', time };
  if (days !== 0) {
    // The fact is narrow: a weekday names a day of the coming week, a date any later one.
    const date = new Intl.DateTimeFormat(locale, {
      ...(days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
      timeZone
    }).format(new Date(cutoff));
    return { day: 'date', date, time };
  }
  const hour = Number(
    new Intl.DateTimeFormat('en', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(
      new Date(cutoff)
    )
  );
  return { day: hour >= EVENING_HOUR ? 'tonight' : 'today', time };
}

/** "Wed 14:00". A deadline within a week is named by its weekday, even today's. */
export function weekdayDeadline(
  asOf: string,
  cutoff: string,
  locale: string,
  timeZone: string
): string {
  const closing = closingDay(asOf, cutoff, locale, timeZone);
  const day =
    closing.day === 'date'
      ? closing.date
      : new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone }).format(new Date(cutoff));
  return `${day} ${closing.time}`;
}

/** The match's zone name, only for a player in another zone (null until the browser knows it). */
export function otherZoneName(
  instant: string,
  locale: string,
  timeZone: string,
  playerZone: string | null
): string | null {
  return playerZone === null || playerZone === timeZone
    ? null
    : zoneName(instant, locale, timeZone);
}
