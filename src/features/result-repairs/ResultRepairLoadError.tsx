import { rootStyles } from '../../root.styles';
import { useOwnRetry } from '../../components/RefreshStatusProvider';
import * as stylex from '@stylexjs/stylex';
import { Notice } from '../../components/ui/Notice/Notice';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { repairDiagnostics as rd } from './repair-diagnostics.styles';
import type { ResultRepairErrorCode } from './repair-model';

export function ResultRepairLoadError({
  code,
  onRetry
}: {
  code: ResultRepairErrorCode;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const denied = code === 'forbidden' || code === 'unauthenticated' || code === 'not_found';
  useOwnRetry(!denied);
  return (
    <main
      data-repair-load-error={denied ? 'denied' : 'unavailable'}
      {...stylex.props(rd.page, rootStyles.belowChips)}
    >
      <h1 {...stylex.props(rd.title)}>{t('matches.corrections.diagnostics.title')}</h1>
      <Card>
        <Notice tone="error" role="alert">
          {t(
            denied
              ? 'matches.corrections.diagnostics.denied'
              : 'matches.corrections.diagnostics.unavailable'
          )}
        </Notice>
        {!denied && (
          <Button variant="secondary" xstyle={rd.controlCompact} onClick={onRetry}>
            {t('matches.corrections.diagnostics.retry')}
          </Button>
        )}
      </Card>
    </main>
  );
}
