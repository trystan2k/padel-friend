import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { CheckboxChip } from '../../components/ui/Chip/CheckboxChip';
import { ChipRow } from '../../components/ui/ChipRow/ChipRow';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import { AvailableEmpty } from './AvailableEmpty';
import type { MatchesData } from './load-matches';
import { MatchDays } from './MatchDays';
import { matchListStyles as s } from './match-list.styles';
import { LoadMoreMatches, MatchListOffline, MatchListStatus } from './MatchListStatus';
import { filtersOf, searchKey, searchOf, type MatchesSearch } from './matches-search';
import { useMatchListing } from './use-match-listing';
import { useMatchesLocation } from './use-matches-location';

const REFRESH_MS = 30_000;

/** The Available tab (frames ENn8Q and kYI9H): filters, then matches by day. */
export function AvailableMatches({
  data,
  latest,
  notices
}: {
  data: MatchesData;
  /** The route's last read; `data` stays behind it when it got no response. */
  latest: MatchesData['list'];
  notices: (reread: () => Promise<boolean>) => ReactNode;
}) {
  const { t } = useTranslation();
  const listing = useMatchListing('available', data.list, latest);
  const location = useMatchesLocation();
  const chips = useRef<HTMLElement>(null);
  /** The choice whose list should take the focus when it arrives. */
  const awaited = useRef<string | null>(null);
  // After "Clear filters" the reader continues at the first day of the full list.
  useEffect(() => {
    if (awaited.current !== searchKey(searchOf(listing.filters))) return;
    awaited.current = null;
    document.getElementById('matches-day-0')?.focus();
  }, [listing.filters]);
  // That list is not coming: a later one must not move the focus.
  useEffect(() => {
    if (latest.lost) awaited.current = null;
  }, [latest]);
  // Re-reading would drop the pages added with "Load more".
  useRouteRefresh({
    scope: 'matches:available',
    enabled: listing.extraPages === 0 && !listing.loading,
    intervalMs: REFRESH_MS
  });

  const busy = location.loading && searchKey(location.search) !== searchKey(data.list.requested);
  // While a new list is on its way the chips show the new choice, else the one of the list.
  const shown: MatchesSearch = busy ? location.search : searchOf(listing.filters);
  const filters = filtersOf(shown);
  const level = data.chrome?.level;

  function choose(next: MatchesSearch, replace = true): boolean {
    if (listing.blocked()) return false;
    location.setSearch(next, replace);
    return true;
  }
  /** The empty card goes away with its button, so focus waits on the filters that stay. */
  function chooseFromCard(next: MatchesSearch, replace?: boolean) {
    if (!choose(next, replace)) return;
    awaited.current = searchKey(next);
    chips.current?.querySelector<HTMLElement>('[role="checkbox"]')?.focus();
  }
  const chip = (
    key: string,
    label: string,
    checked: boolean,
    on: MatchesSearch,
    off: keyof MatchesSearch
  ) => (
    <CheckboxChip
      key={key}
      checked={checked}
      onCheckedChange={(next) => {
        // A choice made on the chips keeps the focus there.
        awaited.current = null;
        choose({ ...shown, ...(next ? on : { [off]: undefined }) });
      }}
    >
      {label}
    </CheckboxChip>
  );

  return (
    <>
      <div {...stylex.props(s.filters)}>
        <ChipRow
          ref={chips}
          render={<fieldset />}
          aria-label={t('matches.filters.label')}
          xstyle={s.chipGutter}
        >
          {/* Hidden without a level; kept while the level is unknown and the filter is on. */}
          {(typeof level === 'number' || filters.my_level) &&
            chip('level', t('matches.filters.myLevel'), filters.my_level, { level: true }, 'level')}
          {chip('today', t('matches.filters.today'), filters.today, { today: true }, 'today')}
          {(['competitive', 'friendly'] as const).map((type) =>
            chip(type, t(`matches.type.${type}`), filters.event_type === type, { type }, 'type')
          )}
        </ChipRow>
      </div>
      <output {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {!busy && listing.announce !== null && t('matches.loaded', { count: listing.announce })}
      </output>
      <div {...stylex.props(s.content, s.afterFilters)}>
        {notices(listing.reread)}
        <MatchListOffline listing={listing} />
        <MatchListStatus listing={listing} />
        {!listing.failed && listing.items.length === 0 && (
          <AvailableEmpty list={listing} level={level} onChoose={chooseFromCard} />
        )}
        <MatchDays items={listing.items} asOf={listing.asOf ?? ''} context="available" />
        <LoadMoreMatches listing={listing} />
      </div>
    </>
  );
}
