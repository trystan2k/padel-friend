import type { CommunityTimezone } from '../community/community-settings';
import { todayInZone } from './league-form';

const DAY = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;

/**
 * How far a season with an end date has run, from 0 to 1. Both ends count as days, and "today" is
 * the calendar day of `now` in the League timezone, so server and browser agree when the server's
 * `now` is passed in.
 */
export function seasonProgress(
  season: { startsOn: string; endsOn: string; timezone: CommunityTimezone },
  now: Date
): { progress: number; daysLeft: number } {
  const start = dayNumber(season.startsOn);
  const end = dayNumber(season.endsOn);
  const today = dayNumber(todayInZone(season.timezone, now));
  const days = end - start + 1;
  return {
    progress: Math.min(1, Math.max(0, (today - start + 1) / days)),
    daysLeft: Math.max(0, end - today)
  };
}
