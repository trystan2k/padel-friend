import * as stylex from '@stylexjs/stylex';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';
import type { MatchListing } from './use-match-listing';
import { matchListStyles as s } from './match-list.styles';

/** The read error and offline notices above a list. A failed read is never an empty state. */
export function MatchListStatus({ listing }: { listing: MatchListing }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { failed, loadError, offline } = listing;
  return (
    <>
      {offline && <output {...stylex.props(s.meta)}>{t('matches.offline')}</output>}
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
                void (!failed && listing.cursor ? listing.loadMore() : router.invalidate())
              }
            >
              {t('matches.retry')}
            </Button>
          }
        >
          {t('matches.error')}
        </Notice>
      )}
    </>
  );
}

export function LoadMoreMatches({ listing }: { listing: MatchListing }) {
  const { t } = useTranslation();
  if (!listing.cursor) return null;
  return (
    <Button
      variant="secondary"
      disabled={listing.loading || listing.offline}
      onClick={() => void listing.loadMore()}
    >
      {listing.loading ? t('matches.loading') : t('matches.loadMore')}
    </Button>
  );
}
