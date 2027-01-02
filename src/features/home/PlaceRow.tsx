import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import type { HomePlace } from './home-contracts';
import { dateTimeLabel } from './home-format';

/** One open match the player can join, opening the match. */
export function PlaceRow({ place, timezone }: { place: HomePlace; timezone: string | null }) {
  const { t, i18n } = useTranslation();
  return (
    <ListRow
      title={place.venue_name}
      meta={[
        dateTimeLabel(
          place.starts_at,
          i18n.resolvedLanguage ?? 'en',
          place.timezone,
          place.timezone !== timezone
        ),
        place.seats &&
          t(place.seats.kind === 'places_left' ? 'home.places.left' : 'home.places.moreToPlay', {
            count: place.seats.count
          })
      ]
        .filter(Boolean)
        .join(' · ')}
      icon="calendar-plus"
      tone="green"
      render={<Link to="/matches/$eventId" params={{ eventId: place.event_id }} />}
    />
  );
}
