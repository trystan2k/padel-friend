/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { RefreshStatusProvider, useRefreshFailure } from '../src/components/RefreshStatusProvider';
import { StatisticsError } from '../src/features/statistics/StatisticsStates';
import type { StatisticsErrorCode } from '../src/features/statistics/statistics-history-contracts';
import { createI18n } from '../src/i18n/config';

afterEach(cleanup);

function Stale() {
  useRefreshFailure('stale');
  return null;
}

const retries = (code: StatisticsErrorCode) => {
  render(
    <I18nextProvider i18n={createI18n('en')}>
      <RefreshStatusProvider>
        <Stale />
        <StatisticsError code={code} onRetry={() => undefined} />
      </RefreshStatusProvider>
    </I18nextProvider>
  );
  return screen.queryAllByRole('button');
};

describe('a failed statistics read under a stale page', () => {
  it('offers one retry: its own', () => {
    expect(retries('STATISTICS_UNAVAILABLE')).toHaveLength(1);
  });

  it('keeps the shared notice when it has no retry to offer', () => {
    expect(retries('STATISTICS_NOT_FOUND')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
