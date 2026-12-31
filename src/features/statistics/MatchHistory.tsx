import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ResultRow, type ResultOutcome } from '../../components/ui/ResultRow/ResultRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { useHoldPageReread, useNewSeed } from '../../lib/page-reread';
import { capitalizeFirst } from '../../lib/capitalize-first';
import { formatSignedDelta } from '../player/rating-format';
import type { StatisticsFilters } from './statistics-contracts';
import type {
  HistoryItem,
  HistoryStatus,
  HistoryView,
  StatisticsErrorCode
} from './statistics-history-contracts';
import { getStatisticsHistory } from './statistics-history.functions';
import { historyStyles as s } from './statistics-history.styles';
import { StatisticsError } from './StatisticsStates';

const UNSCORED: Record<
  Exclude<HistoryStatus, 'played' | 'incomplete'>,
  Extract<ResultOutcome, 'disputed' | 'pending' | 'awaiting' | 'cancelled' | 'reserve'>
> = {
  disputed: 'disputed',
  pending: 'pending',
  awaiting_result: 'awaiting',
  canceled: 'cancelled',
  reserve_not_playing: 'reserve'
};

type Sign =
  | { outcome: 'won' | 'lost' | 'draw'; letter: string }
  | { outcome: Exclude<ResultOutcome, 'won' | 'lost' | 'draw'>; letter?: never };

const DECIDED = { win: 'won', loss: 'lost', draw: 'draw' } as const;

function failureCode(cause: unknown): StatisticsErrorCode {
  return cause instanceof Error && cause.message.includes('UNAUTHENTICATED')
    ? 'STATISTICS_UNAUTHENTICATED'
    : 'STATISTICS_UNAVAILABLE';
}

const yearOf = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(new Date(instant));

type Month = { key: string; label: string; items: HistoryItem[] };

/** Months are read in each match's own timezone; the year shows when it is not the current one. */
function groupByMonth(items: HistoryItem[], now: string, locale: string): Month[] {
  const months = new Map<string, Month>();
  for (const item of items) {
    const at = new Date(item.sort_at);
    const year = yearOf(item.sort_at, item.timezone);
    const month = new Intl.DateTimeFormat('en', { month: '2-digit', timeZone: item.timezone });
    const key = `${year}-${month.format(at)}`;
    let group = months.get(key);
    if (!group) {
      const label = new Intl.DateTimeFormat(locale, {
        month: 'long',
        ...(year !== yearOf(now, item.timezone) && { year: 'numeric' }),
        timeZone: item.timezone
      }).format(at);
      group = { key, label: capitalizeFirst(label, locale), items: [] };
      months.set(key, group);
    }
    group.items.push(item);
  }
  return [...months.values()];
}

/**
 * The caller's match history by month, newest first, with keyset "load more". Unconfirmed entries
 * show no score and never look like played matches. A page served from another statistics revision
 * is never appended: the list reloads from the top.
 */
export function MatchHistory({
  initial,
  filters,
  initialError = null,
  now,
  playerId,
  empty
}: {
  initial: HistoryView | null;
  filters: StatisticsFilters;
  initialError?: StatisticsErrorCode | null;
  /** The loader's clock, so that server and browser agree on the current year. */
  now: string;
  /** The caller, for "My statistics". */
  playerId: string | null;
  /** Shown when the history is read and holds nothing. */
  empty?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<HistoryItem[]>(initial?.items ?? []);
  const [cursor, setCursor] = useState<string | null>(initial?.next_cursor ?? null);
  const [read, setRead] = useState(initial !== null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<StatisticsErrorCode | null>(initialError);

  useHoldPageReread(items.length > (initial?.items.length ?? 0));
  useNewSeed(initial, (next) => {
    // A failed read keeps the rows on screen.
    if (!next) return;
    setItems(next.items);
    setCursor(next.next_cursor);
    setRead(true);
    setError(null);
  });

  async function load(from: string | null) {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const response = await getStatisticsHistory({
        data: { ...filters, limit: 20, includePartner: true, ...(from ? { cursor: from } : {}) }
      });
      if (response.status === 'error') {
        setError(response.code);
        // A page from another revision is never appended: restart from the top next time.
        if (response.code === 'STATISTICS_STALE_REVISION') setCursor(null);
        return;
      }
      setRead(true);
      setItems((current) => (from ? [...current, ...response.value.items] : response.value.items));
      setCursor(response.value.next_cursor);
    } catch (cause) {
      setError(failureCode(cause));
    } finally {
      setLoading(false);
    }
  }

  const restart = !read || error === 'STATISTICS_STALE_REVISION' || cursor === null;
  // A cancelled match is history from its start time; until then My matches shows it. Filtered
  // here, after paging: a page can show fewer rows than it holds, or none.
  const past = items.filter(
    (item) => item.status !== 'canceled' || Date.parse(item.sort_at) <= Date.parse(now)
  );
  return (
    <>
      {error && <StatisticsError code={error} onRetry={() => void load(restart ? null : cursor)} />}
      {!error && read && past.length === 0 && !cursor && empty}
      {groupByMonth(past, now, i18n.language).map((month, index) => {
        const id = `matches-month-${month.key}`;
        return (
          <section key={month.key} aria-labelledby={id} {...stylex.props(s.month)}>
            <SectionHeader
              level={2}
              id={id}
              title={month.label}
              link={
                index === 0 && playerId ? (
                  <TextLink to="/players/$playerId" params={{ playerId }}>
                    {t('statistics.history.myStatistics')}
                  </TextLink>
                ) : undefined
              }
            />
            <ListCard aria-labelledby={id}>
              {month.items.map((item) => (
                <HistoryRow
                  key={item.key}
                  item={item}
                  showCommunity={filters.communityId === null}
                />
              ))}
            </ListCard>
          </section>
        );
      })}
      {cursor && (
        <Button variant="secondary" busy={loading} onClick={() => void load(cursor)}>
          {t(loading ? 'statistics.history.loadingMore' : 'statistics.history.loadMore')}
        </Button>
      )}
    </>
  );
}

function HistoryRow({ item, showCommunity }: { item: HistoryItem; showCommunity: boolean }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const scored = item.status === 'played' || item.status === 'incomplete';
  const partner = item.partner?.display_name;
  const titled = (key: 'won' | 'lost' | 'draw' | 'incomplete') =>
    partner
      ? t(`statistics.history.row.${key}With`, { name: partner })
      : t(`statistics.history.row.${key}`);

  let sign: Sign;
  let title: string;
  if (item.status === 'played' && item.outcome) {
    const outcome = DECIDED[item.outcome];
    sign = { outcome, letter: t(`statistics.history.letter.${outcome}`) };
    title = titled(outcome);
  } else if (item.status === 'played') {
    sign = { outcome: 'incomplete' };
    title = t('statistics.history.status.played');
  } else if (item.status === 'incomplete') {
    sign = { outcome: 'incomplete' };
    title = titled('incomplete');
  } else {
    sign = { outcome: UNSCORED[item.status] };
    title =
      item.status === 'disputed' || item.status === 'canceled'
        ? t(`statistics.history.status.${item.status}`)
        : t(`statistics.history.row.${item.status}`);
  }

  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: item.timezone
  }).format(new Date(item.sort_at));
  const ranked = item.league_name !== null || item.league_id !== null;
  const detail =
    item.status === 'disputed'
      ? t('statistics.history.meta.underReview')
      : item.status === 'awaiting_result'
        ? item.venue_name
        : item.status === 'canceled'
          ? t('statistics.history.meta.noResult')
          : item.status === 'reserve_not_playing'
            ? t('statistics.history.meta.neverFilled')
            : ranked
              ? t('matches.competition.ranked')
              : t(`matches.type.${item.match_type}`);
  const namesLeague = item.league_name !== null && detail === t('matches.competition.ranked');

  // Stored sets are team A first: a player on team B reads their own games first.
  const sets =
    scored && item.sets
      ? item.sets.map((set) => {
          const [own, other] =
            item.viewer_side === 'team_b'
              ? [set.team_b_games, set.team_a_games]
              : [set.team_a_games, set.team_b_games];
          // Word joiners keep a set score on one line.
          return `${own}\u2060–\u2060${other}`;
        })
      : undefined;
  const delta = scored ? item.rating_delta : null;
  const change =
    delta === null
      ? undefined
      : {
          text: formatSignedDelta(delta, locale),
          spoken: t('statistics.history.ratingChange', {
            delta: formatSignedDelta(delta, locale)
          }),
          gain: delta > 0
        };

  return (
    <ResultRow
      {...sign}
      title={title}
      meta={
        <>
          <time dateTime={item.sort_at}>{date}</time>
          {` · ${detail}`}
          {namesLeague && (
            <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
              {`, ${t('statistics.history.league', { name: item.league_name })}`}
            </span>
          )}
          {showCommunity && ` · ${item.community_name}`}
        </>
      }
      sets={sets}
      change={change}
      render={
        scored && item.game_group_id !== null ? (
          <Link
            to="/matches/$eventId/groups/$groupId"
            params={{ eventId: item.event_id, groupId: item.game_group_id }}
          />
        ) : (
          <Link to="/matches/$eventId" params={{ eventId: item.event_id }} />
        )
      }
    />
  );
}
