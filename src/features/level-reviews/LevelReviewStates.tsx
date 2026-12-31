import { rootStyles } from '../../root.styles';
import { useOwnRetry } from '../../components/RefreshStatusProvider';
import * as stylex from '@stylexjs/stylex';
import { Notice } from '../../components/ui/Notice/Notice';
import { Button } from '../../components/ui/Button/Button';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { useTranslation } from 'react-i18next';
import { normalizeReturnPath } from '../auth/return-path';
import { levelReviewErrorKind } from './level-review-form';
import type { LevelReviewErrorCode } from './level-review-contracts';
import { levelReview as s } from './level-review.styles';

/** Route-level pending state shared by the level review pages. */
export function LevelReviewLoading({ title, description }: { title: string; description: string }) {
  return (
    <main {...stylex.props(s.page)}>
      <output {...stylex.props(s.card)}>
        <span {...stylex.props(s.cardTitle)}>{title}</span>
        <span {...stylex.props(s.muted)}>{description}</span>
      </output>
    </main>
  );
}

/**
 * Explicit failure state. A denial, a missing request or an outage is always shown as such,
 * never as an empty list; only transient failures offer a retry, an expired session offers sign-in.
 */
export function LevelReviewLoadError({
  code,
  onRetry,
  returnPath = '/level-reviews',
  backTo = '/me'
}: {
  code: LevelReviewErrorCode;
  onRetry?: () => void;
  returnPath?: string;
  backTo?: '/me' | '/level-reviews';
}) {
  const { t } = useTranslation();
  const kind = levelReviewErrorKind(code);
  const retryable = kind === 'unavailable';
  useOwnRetry(retryable);
  return (
    <main {...stylex.props(s.page, rootStyles.belowChips)}>
      <Notice
        tone="error"
        role="alert"
        action={
          <div {...stylex.props(s.actions)}>
            {retryable && onRetry && (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                {t('levelReview.errors.retry')}
              </Button>
            )}
            {kind === 'unauthenticated' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  window.location.assign(
                    `/login?next=${encodeURIComponent(normalizeReturnPath(returnPath))}`
                  )
                }
              >
                {t('signIn')}
              </Button>
            )}
            <TextLink to={backTo}>
              {t(backTo === '/me' ? 'levelReview.request.backLabel' : 'levelReview.detail.back')}
            </TextLink>
          </div>
        }
      >
        <p {...stylex.props(s.cardTitle)}>{t('levelReview.loadErrorTitle')}</p>
        <span>{t(`levelReview.errors.${kind}`)}</span>
      </Notice>
    </main>
  );
}
