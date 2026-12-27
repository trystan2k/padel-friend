/**
 * Home's date and time labels. Every "now" is the server's `asOf` and every zone is explicit, so
 * server render and hydration produce the same text.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type DayPart = 'morning' | 'afternoon' | 'evening';

function format(instant: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, options).format(new Date(instant));
}

/** Days since the epoch of the instant's calendar day in a zone. */
export function dayNumber(instant: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  }).formatToParts(new Date(instant));
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(read('year'), read('month') - 1, read('day')) / DAY_MS;
}

export function dayPart(asOf: string, timeZone: string): DayPart {
  const hour = Number(format(asOf, 'en', { timeZone, hour: '2-digit', hourCycle: 'h23' }));
  if (hour >= 5 && hour < 12) return 'morning';
  return hour >= 12 && hour < 19 ? 'afternoon' : 'evening';
}

/** Without a community zone the date is the UTC calendar day, and says so. */
export function greetingDate(asOf: string, locale: string, timeZone: string | null): string {
  const day = format(asOf, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: timeZone ?? 'UTC'
  });
  return timeZone === null ? `${day} · UTC` : day;
}

export function startTime(instant: string, locale: string, timeZone: string): string {
  return format(instant, locale, { hour: 'numeric', minute: '2-digit', timeZone });
}

export function zoneName(instant: string, locale: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone,
    timeZoneName: 'short'
  }).formatToParts(new Date(instant));
  return parts.find((part) => part.type === 'timeZoneName')?.value ?? timeZone;
}

/** "Sat, Sep 28, 9:00 AM", with the zone name when the reader could assume another one. */
export function dateTimeLabel(
  instant: string,
  locale: string,
  timeZone: string,
  showZone: boolean
): string {
  return format(instant, locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    ...(showZone && { timeZoneName: 'short' }),
    timeZone
  });
}

export function dueLabel(
  instant: string,
  locale: string,
  timeZone: string,
  showZone: boolean
): string {
  return format(instant, locale, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    ...(showZone && { timeZoneName: 'short' }),
    timeZone
  });
}

/**
 * The first line of the next match card. Within 24 hours: "Today" and "in 9 hours"; later: the
 * date and "in 21 days". Days are counted on the calendar of the match's zone.
 */
export function relativeStart(
  asOf: string,
  startsAt: string,
  locale: string,
  timeZone: string
): { day: string; relative: string } {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const days = dayNumber(startsAt, timeZone) - dayNumber(asOf, timeZone);
  const ahead = Date.parse(startsAt) - Date.parse(asOf);
  if (ahead >= DAY_MS)
    return {
      day: format(startsAt, locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone
      }),
      relative: relative.format(days, 'day')
    };
  const day = relative.format(days, 'day');
  return {
    day: day.charAt(0).toLocaleUpperCase(locale) + day.slice(1),
    relative:
      ahead >= HOUR_MS
        ? relative.format(Math.floor(ahead / HOUR_MS), 'hour')
        : relative.format(Math.max(1, Math.ceil(ahead / 60_000)), 'minute')
  };
}
