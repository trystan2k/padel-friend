import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Divider } from '../../components/ui/Divider/Divider';
import { Card } from '../../components/ui/Card/Card';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type {
  LevelReviewCursor,
  LevelReviewDto,
  LevelReviewErrorCode
} from './level-review-contracts';
import { useHoldPageReread, useNewSeed } from '../../lib/page-reread';
import { levelReviewClubhouse as c } from './level-review-clubhouse.styles';
import { levelReviewErrorCode } from './level-review-errors';
import { formatRequestedRange, formatReviewDate } from './level-review-format';
import { isActiveLevelReview, levelReviewErrorKind } from './level-review-form';
import { LEVEL_REVIEW_HISTORY_PAGE_SIZE } from './level-review-view';
import { listMyLevelReviewRequests } from './level-review.functions';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { LevelReviewLinkIcon, LevelReviewStatusChip } from './LevelReviewParts';

/**
 * The player's own requests, newest first, with keyset "load more" (frame A9f626). A failed page
 * keeps the rows already shown and offers a retry; it never turns into an empty list.
 */
export function PlayerLevelReviewHistory({
  initial,
  nextCursor
}: {
  initial: LevelReviewDto[];
  nextCursor: LevelReviewCursor | null;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LevelReviewErrorCode | null>(null);
  const active = items.find((item) => isActiveLevelReview(item.status));
  useHoldPageReread(items.length > initial.length);
  useNewSeed(initial, (next) => {
    setItems(next);
    setCursor(nextCursor);
    setError(null);
  });

  async function loadMore() {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const page = await listMyLevelReviewRequests({
        data: { limit: LEVEL_REVIEW_HISTORY_PAGE_SIZE, cursor }
      });
      setItems((current) => [...current, ...page.items]);
      setCursor(page.next_cursor);
    } catch (cause) {
      setError(levelReviewErrorCode(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main data-route-chrome="navigation" {...stylex.props(c.page)}>
      <TopBar
        xstyle={c.barFrame}
        titleAs="p"
        title={t('levelReview.entry.title')}
        back={{ to: '/me', label: t('levelReview.request.backLabel') }}
      />
      <div {...stylex.props(c.heading)}>
        <h1 {...stylex.props(c.pageTitle)}>{t('levelReview.history.title')}</h1>
        <p {...stylex.props(c.body)}>{t('levelReview.history.subtitle')}</p>
      </div>
      {!active && (
        <ButtonLink to="/level-reviews/new" variant="secondary">
          {t('levelReview.history.newRequest')}
        </ButtonLink>
      )}
      {items.length === 0 ? (
        <Card xstyle={c.card}>
          <h2 {...stylex.props(c.cardHeading)}>{t('levelReview.history.emptyTitle')}</h2>
          <p {...stylex.props(c.meta)}>{t('levelReview.history.emptyDescription')}</p>
        </Card>
      ) : (
        <ul {...stylex.props(c.cardList)}>
          {items.map((item) => {
            const decided = item.status === 'approved' || item.status === 'rejected';
            return (
              <li key={item.id}>
                <Card xstyle={c.card}>
                  <div {...stylex.props(c.cardHeader)}>
                    <h2 {...stylex.props(c.cardHeading)}>
                      {t('levelReview.history.itemRequested', {
                        range: formatRequestedRange(item, locale, t)
                      })}
                    </h2>
                    <LevelReviewStatusChip status={item.status} />
                  </div>
                  <p {...stylex.props(c.meta)}>
                    {t('levelReview.history.itemSubmitted', {
                      date: formatReviewDate(item.created_at, locale)
                    })}
                  </p>
                  <Divider />
                  <p {...stylex.props(decided ? c.userText : c.meta)}>
                    {(decided && item.decision_note) ||
                      t(`levelReview.status.detail.${item.status}`)}
                  </p>
                  <Link
                    to="/level-reviews/$requestId"
                    params={{ requestId: item.id }}
                    {...stylex.props(c.linkRow)}
                  >
                    <LevelReviewLinkIcon />
                    {t(
                      item.id === active?.id
                        ? 'levelReview.history.viewActive'
                        : 'levelReview.history.viewRequest'
                    )}
                  </Link>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <div {...stylex.props(c.footer)}>
        {items.length > 0 && (
          <p aria-live="polite" {...stylex.props(c.meta)}>
            {t('levelReview.history.showing', { count: items.length })}
          </p>
        )}
        {error && (
          <p role="alert" {...stylex.props(c.alertText)}>
            {t(`levelReview.errors.${levelReviewErrorKind(error)}`)}
          </p>
        )}
        {cursor && (
          <Button variant="secondary" size="sm" busy={loading} onClick={() => void loadMore()}>
            {t(
              loading
                ? 'levelReview.history.loadingMore'
                : error
                  ? 'levelReview.errors.retry'
                  : 'levelReview.history.loadMore'
            )}
          </Button>
        )}
      </div>
    </main>
  );
}
