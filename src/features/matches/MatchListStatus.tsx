import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';
import type { MatchListing } from './use-match-listing';
import { matchListStyles as s } from './match-list.styles';

/**
 * The offline line at the top of a tab. One offline message at a time: the page's stale notice,
 * which also offers Retry, takes its place.
 */
export function MatchListOffline({ listing }: { listing: MatchListing }) {
  const { t } = useTranslation();
  if (!listing.offline || listing.stale) return null;
  return <output {...stylex.props(s.meta)}>{t('matches.offline')}</output>;
}

/** The read error notice above a list. A failed read is never an empty state. */
export function MatchListStatus({
  listing,
  message
}: {
  listing: MatchListing;
  /** For a list that is only one part of its page. */
  message?: string;
}) {
  const { t } = useTranslation();
  const { failed, loadError, offline } = listing;
  return (
    <>
      {(failed || (loadError && !offline)) && (
        <Notice
          tone="error"
          role="alert"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                // A failed page is asked for again; anything else reloads the route.
                void (loadError === 'page' ? listing.loadMore() : listing.reread())
              }
            >
              {t('matches.retry')}
            </Button>
          }
        >
          {message ?? t('matches.error')}
        </Notice>
      )}
    </>
  );
}

export function LoadMoreMatches({
  listing,
  label
}: {
  listing: MatchListing;
  /** Accessible name, when the page has another "Load more". */
  label?: string;
}) {
  const { t } = useTranslation();
  if (!listing.cursor) return null;
  return (
    <Button
      variant="secondary"
      aria-label={label}
      disabled={listing.loading || listing.offline}
      onClick={() => void listing.loadMore()}
    >
      {listing.loading ? t('matches.loading') : t('matches.loadMore')}
    </Button>
  );
}
