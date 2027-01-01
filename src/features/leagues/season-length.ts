import { isCalendarDate } from './league-form';

export type SeasonLength = { unit: 'weeks' | 'days'; count: number };

const DAY = 86_400_000;

/**
 * How long a League lasts: both days count, whole weeks are weeks and everything else is days.
 * The days are calendar days (`YYYY-MM-DD`) counted in UTC, so a clock change has no effect.
 */
export function seasonLength(startDate: string, endDate: string): SeasonLength | null {
  if (!isCalendarDate(startDate) || !isCalendarDate(endDate) || endDate < startDate) return null;
  const days =
    (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / DAY + 1;
  return days % 7 === 0 ? { unit: 'weeks', count: days / 7 } : { unit: 'days', count: days };
}

/** English says "an" before 8, 11, 18 and the numbers read that way (80, 800, 11 000). */
export const takesAn = (count: number) => /^(8\d*|(11|18)(\d{3})*)$/.test(String(count));
