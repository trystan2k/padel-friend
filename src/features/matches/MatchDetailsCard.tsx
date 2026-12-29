import * as stylex from '@stylexjs/stylex';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import type { MatchEventDetail } from './match-contracts';
import { matchDetailsCardStyles as s } from './match-details-card.styles';

type MatchDetails = Pick<
  MatchEventDetail,
  'creator_name' | 'court_booked' | 'court_notes' | 'payment_note' | 'notes'
>;

/** The facts below the venue (frame fo8Zn, "Details"), only those that have a value. */
export function MatchDetailsCard({
  event,
  price = null
}: {
  event: MatchDetails;
  /** For a player with a place, who sees no stat strip. */
  price?: string | null;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const booked = event.court_booked;
  const rows = [
    { key: 'organizer', value: event.creator_name },
    { key: 'price', value: price },
    {
      key: 'courtBooked',
      value: booked === undefined ? null : t(`matches.detail.details.${booked ? 'yes' : 'no'}`)
    },
    { key: 'courtNotes', value: event.court_notes },
    { key: 'payment', value: event.payment_note },
    { key: 'notes', value: event.notes }
  ].filter((row): row is { key: string; value: string } => Boolean(row.value?.trim()));
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby={headingId} {...stylex.props(s.section)}>
      <SectionHeader id={headingId} level={2} title={t('matches.detail.details.title')} />
      <ListCard>
        {rows.map((row) => (
          <dl key={row.key} {...stylex.props(s.block)}>
            <dt {...stylex.props(s.label)}>{t(`matches.detail.details.${row.key}`)}</dt>
            <dd {...stylex.props(s.value)}>{row.value}</dd>
          </dl>
        ))}
      </ListCard>
    </section>
  );
}
