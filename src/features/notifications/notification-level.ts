import { formatLevel } from '../player/rating-format';

/** The sentence assistive technology reads for a level change, in the direction it went. */
export function levelSummary(
  t: (key: string, options: Record<string, string>) => string,
  locale: string,
  before: number,
  after: number
): string {
  const values = { before: formatLevel(before, locale), after: formatLevel(after, locale) };
  // Compared as shown, like the card itself.
  if (values.before === values.after) return t('notifications.level.same', values);
  return t(after > before ? 'notifications.level.up' : 'notifications.level.down', values);
}
