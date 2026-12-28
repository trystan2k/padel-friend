import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import type { MatchesData } from './load-matches';
import { zonesOf } from './MatchDays';
import { matchListStyles as s } from './match-list.styles';
import { LoadMoreMatches, MatchListStatus } from './MatchListStatus';
import { MatchCard } from './MatchCard';
import { useMatchListing } from './use-match-listing';

/** Past as one flat list above its history. */
export function MatchList({
  data,
  notices,
  history
}: {
  data: MatchesData;
  notices: ReactNode;
  history?: ReactNode;
}) {
  const { t } = useTranslation();
  const listing = useMatchListing('past', data.list);
  const { items } = listing;
  const asOf = listing.asOf ?? '';
  return (
    <div {...stylex.props(s.content)}>
      {notices}
      <MatchListStatus listing={listing} />
      {history}
      {!listing.failed && items.length === 0 && (
        <EmptyState
          icon="calendar-search"
          title={t('matches.empty.past')}
          body={t('matches.emptyHint.past')}
          actions={
            <ButtonLink to="/matches/create" size="md">
              {t('matches.create')}
            </ButtonLink>
          }
        />
      )}
      {items.length > 0 && (
        <section aria-label={t('matches.tabs.past')} {...stylex.props(s.group)}>
          {items.map((event) => (
            <MatchCard
              key={event.event_id}
              event={event}
              asOf={asOf}
              context="my"
              showZone={zonesOf(items)}
              dateInTime
              headingLevel={2}
            />
          ))}
        </section>
      )}
      <LoadMoreMatches listing={listing} />
    </div>
  );
}
