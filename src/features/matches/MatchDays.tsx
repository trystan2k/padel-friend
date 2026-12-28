import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { capitalizeFirst } from '../../lib/capitalize-first';
import { dayNumber } from '../home/home-format';
import type { MatchCardContext } from './match-card-model';
import type { MatchEventListItem } from './match-contracts';
import { MatchCard } from './MatchCard';
import { matchListStyles as s } from './match-list.styles';

type Day = { label: string; items: MatchEventListItem[] };

/** Consecutive events with the same day heading, each day read in the event's own timezone. */
function groupByDay(
  items: MatchEventListItem[],
  label: (event: MatchEventListItem) => string
): Day[] {
  const days: Day[] = [];
  for (const event of items) {
    const heading = label(event);
    const last = days.at(-1);
    if (last?.label === heading) last.items.push(event);
    else days.push({ label: heading, items: [event] });
  }
  return days;
}

export const zonesOf = (items: MatchEventListItem[]) =>
  new Set(items.map((event) => event.timezone)).size > 1;

/** Cards under "Today", "Tomorrow" or date headings, relative to the list's server snapshot. */
export function MatchDays({
  items,
  asOf,
  context,
  showZone = zonesOf(items)
}: {
  items: MatchEventListItem[];
  asOf: string;
  context: MatchCardContext;
  /** When the page shows more matches than the days. */
  showZone?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const days = groupByDay(items, (event) => {
    const date = new Intl.DateTimeFormat(i18n.language, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: event.timezone
    }).format(new Date(event.starts_at));
    const ahead = asOf
      ? dayNumber(event.starts_at, event.timezone) - dayNumber(asOf, event.timezone)
      : null;
    if (ahead === 0) return t('matches.day.today', { date });
    return ahead === 1 ? t('matches.day.tomorrow', { date }) : capitalizeFirst(date, i18n.language);
  });
  return (
    <>
      {days.map((day, index) => {
        // Chronological order across timezones can repeat a date in nonconsecutive groups.
        const id = `matches-day-${index}`;
        return (
          <section key={`${index}-${day.label}`} aria-labelledby={id} {...stylex.props(s.group)}>
            <SectionHeader level={2} id={id} focusable title={day.label} />
            {day.items.map((event) => (
              <MatchCard
                key={event.event_id}
                event={event}
                asOf={asOf}
                context={context}
                showZone={showZone}
              />
            ))}
          </section>
        );
      })}
    </>
  );
}
