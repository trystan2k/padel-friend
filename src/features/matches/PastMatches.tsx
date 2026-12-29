import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import type { IconName } from '../../components/ui/Icon/Icon';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import { NotificationRow } from '../../components/ui/NotificationRow/NotificationRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { dueLabel } from '../home/home-format';
import { MatchHistory } from '../statistics/MatchHistory';
import type { StatisticsFilters } from '../statistics/statistics-contracts';
import type { HistoryView, StatisticsResponse } from '../statistics/statistics-history-contracts';
import type { MatchesData } from './load-matches';
import type { MatchEventListItem, ResultsToReview, ResultToReview } from './match-contracts';
import { matchListStyles as s } from './match-list.styles';
import { LoadMoreMatches, MatchListOffline, MatchListStatus } from './MatchListStatus';
import { useMatchListing } from './use-match-listing';

export type PastData = {
  filters: StatisticsFilters;
  history: StatisticsResponse<HistoryView>;
  reviews: ResultsToReview;
  /** The loader's clock: years are shown relative to it on server and browser alike. */
  now: string;
  playerId: string | null;
};

/** "Wed, Sep 18", with the year when it is not the current one. */
function dayLabel(instant: string, locale: string, timeZone: string, now: string): string {
  const year = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone });
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(year.format(new Date(instant)) !== year.format(new Date(now)) && { year: 'numeric' }),
    timeZone
  }).format(new Date(instant));
}

/** Results waiting for this player, answered on the match page and never from here. */
function ReviewSection({ reviews, now }: { reviews: ResultsToReview; now: string }) {
  const { t, i18n } = useTranslation();
  const items = reviews.status === 'ok' ? reviews.items : [];
  const incomplete = reviews.status === 'unavailable' || reviews.partial;
  if (items.length === 0 && !incomplete) return null;
  const more = reviews.status === 'ok' ? reviews.total - items.length : 0;

  function row(review: ResultToReview) {
    const { venue_name: venue, timezone, submitter_name: name } = review;
    // Word joiners keep a set score on one line; the sets arrive with the caller's side first.
    const score = review.sets
      .map((set) => `${set.team_a_games}\u2060–\u2060${set.team_b_games}`)
      .join(', ');
    const date = dayLabel(review.starts_at, i18n.language, timezone, now);
    const meta = [
      date,
      name && t('matches.review.from', { name }),
      t('matches.review.due', {
        due: dueLabel(review.deadline_at, i18n.language, timezone, false)
      })
    ].filter(Boolean);
    return (
      <NotificationRow
        key={review.group_id}
        icon="clipboard-check"
        tone="amber"
        title={t('matches.review.question', { score })}
        meta={meta.join(' · ')}
        actions={
          <ButtonLink
            to="/matches/$eventId"
            params={{ eventId: review.event_id }}
            aria-label={t('matches.review.actionName', { score, venue, date })}
          >
            {t('matches.review.action')}
          </ButtonLink>
        }
      />
    );
  }

  return (
    <section aria-labelledby="matches-review" {...stylex.props(s.group)}>
      <SectionHeader level={2} id="matches-review" title={t('matches.review.title')} />
      {incomplete && (
        <Notice tone="warning" render={<output />}>
          {t('matches.review.partial')}
        </Notice>
      )}
      {items.length > 0 && <ListCard aria-labelledby="matches-review">{items.map(row)}</ListCard>}
      {more > 0 && <p {...stylex.props(s.meta)}>{t('matches.review.more', { count: more })}</p>}
    </section>
  );
}

type EventState = 'cancelled' | 'awaiting_results' | 'partially_resolved' | 'completed';

const STATE_TILE: Record<EventState, { icon: IconName; tone: 'green' | 'amber' | 'neutral' }> = {
  cancelled: { icon: 'ban', tone: 'neutral' },
  awaiting_results: { icon: 'hourglass', tone: 'amber' },
  partially_resolved: { icon: 'hourglass', tone: 'amber' },
  completed: { icon: 'circle-check', tone: 'green' }
};

const stateOf = (event: MatchEventListItem): EventState =>
  event.status === 'cancelled' ? 'cancelled' : event.result_summary.result_resolution;

/**
 * The Past tab (frames w25dY and iMrfM): results to review, one history by month, then the events
 * the caller organized without playing. Each of the three reads fails on its own.
 */
export function PastMatches({
  data,
  latest,
  past,
  notices
}: {
  data: MatchesData;
  /** The route's last read; `data` stays behind it when it got no response. */
  latest: MatchesData['list'];
  past: PastData;
  notices: (reread: () => Promise<boolean>) => ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const organized = useMatchListing('organized_past', data.list, latest);
  const { filters, history, reviews, now, playerId } = past;
  const { items } = organized;
  // The empty state is a statement about everything: a failed read is never "nothing".
  const nothingElse =
    reviews.status === 'ok' &&
    !reviews.partial &&
    reviews.total === 0 &&
    !organized.failed &&
    !organized.cursor &&
    items.length === 0;

  return (
    <div {...stylex.props(s.content, s.headGap)}>
      {notices(organized.reread)}
      <MatchListOffline listing={organized} />
      <ReviewSection reviews={reviews} now={now} />
      <MatchHistory
        key={filters.communityId}
        filters={filters}
        initial={history.status === 'ok' ? history.value : null}
        initialError={history.status === 'error' ? history.code : null}
        now={now}
        playerId={playerId}
        empty={
          nothingElse && (
            <EmptyState
              icon="calendar-search"
              title={t('matches.empty.past')}
              body={t('matches.emptyHint.past')}
              actions={
                <ButtonLink
                  to="/matches"
                  search={{ community: filters.communityId ?? undefined }}
                  size="md"
                >
                  {t('matches.empty.find')}
                </ButtonLink>
              }
            />
          )
        }
      />
      <MatchListStatus listing={organized} message={t('matches.organized.error')} />
      {items.length > 0 && (
        <section aria-labelledby="matches-organized" {...stylex.props(s.group)}>
          <SectionHeader level={2} id="matches-organized" title={t('matches.organized.title')} />
          <ListCard aria-labelledby="matches-organized">
            {items.map((event) => {
              const state = stateOf(event);
              return (
                <ListRow
                  key={event.event_id}
                  {...STATE_TILE[state]}
                  title={event.venue_name}
                  meta={`${dayLabel(event.starts_at, i18n.language, event.timezone, now)} · ${t(`matches.organized.state.${state}`)}`}
                  render={<Link to="/matches/$eventId" params={{ eventId: event.event_id }} />}
                />
              );
            })}
          </ListCard>
          <LoadMoreMatches listing={organized} label={t('matches.organized.loadMore')} />
        </section>
      )}
    </div>
  );
}
