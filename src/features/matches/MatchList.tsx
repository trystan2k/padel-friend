import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import type { MatchesData } from './load-matches';
import { MatchDays, zonesOf } from './MatchDays';
import { matchListStyles as s } from './match-list.styles';
import { LoadMoreMatches, MatchListStatus } from './MatchListStatus';
import { MatchCard } from './MatchCard';
import { useMatchListing } from './use-match-listing';

/** My matches by day, and Past as one flat list above its history. */
export function MatchList({
  entry,
  data,
  notices,
  history
}: {
  entry: 'my' | 'past';
  data: MatchesData;
  notices: ReactNode;
  history?: ReactNode;
}) {
  const { t } = useTranslation();
  const listing = useMatchListing(entry, data.list);
  // Past holds its own history pages, which a re-read would drop.
  useRouteRefresh({
    scope: `matches:${entry}`,
    enabled: entry === 'my' && listing.extraPages === 0,
    intervalMs: 30_000
  });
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
          title={t(`matches.empty.${entry}`)}
          body={t(`matches.emptyHint.${entry}`)}
          actions={
            <ButtonLink to="/matches/create" size="md">
              {t('matches.create')}
            </ButtonLink>
          }
        />
      )}
      {entry === 'my' ? (
        <MatchDays items={items} asOf={asOf} context="my" />
      ) : (
        items.length > 0 && (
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
        )
      )}
      <LoadMoreMatches listing={listing} />
    </div>
  );
}
