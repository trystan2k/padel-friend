/**
 * Row times of the inbox. "Now" is the server's `asOf` and the zone is explicit, so server render
 * and hydration produce the same text.
 */
import { dayNumber } from '../home/home-format';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Calendar days between the notice and `asOf` in the zone; 0 is today. */
export function daysAgo(instant: string, asOf: string, timeZone: string): number {
  return Math.max(0, dayNumber(asOf, timeZone) - dayNumber(instant, timeZone));
}

function capitalize(value: string, locale: string): string {
  return value.charAt(0).toLocaleUpperCase(locale) + value.slice(1);
}

function duration(value: number, unit: 'minute' | 'hour', locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(value);
}

/** "Now", "4 min", "2 hr", "Yesterday", a weekday within a week, then a short date. */
export function shortTime(instant: string, asOf: string, locale: string, timeZone: string): string {
  const days = daysAgo(instant, asOf, timeZone);
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (days === 0) {
    const elapsed = Math.max(0, Date.parse(asOf) - Date.parse(instant));
    if (elapsed < MINUTE_MS) return capitalize(relative.format(0, 'second'), locale);
    return elapsed < HOUR_MS
      ? duration(Math.floor(elapsed / MINUTE_MS), 'minute', locale)
      : duration(Math.floor(elapsed / HOUR_MS), 'hour', locale);
  }
  if (days === 1) return capitalize(relative.format(-1, 'day'), locale);
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    ...(days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })
  }).format(new Date(instant));
}

/** "19 Nov 2024 · 10:30" on a detail page; without a zone, UTC and it says so. */
export function receivedTime(instant: string, locale: string, timeZone?: string | null): string {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: timeZone ?? 'UTC', ...options }).format(
      new Date(instant)
    );
  const date = format({ day: 'numeric', month: 'short', year: 'numeric' });
  const time = format({
    hour: 'numeric',
    minute: '2-digit',
    ...(!timeZone && { timeZoneName: 'short' })
  });
  return `${date} · ${time}`;
}

/** The full date and time, for assistive technology. */
export function fullTime(instant: string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short'
  }).format(new Date(instant));
}
