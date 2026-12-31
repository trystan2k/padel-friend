/** @vitest-environment jsdom */
import { act, cleanup, render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResultRepairDiagnostics as Diagnostics } from '../src/features/result-repairs/repair-model';
import { ResultRepairDiagnostics } from '../src/features/result-repairs/ResultRepairDiagnostics';
import { createI18n } from '../src/i18n/config';

vi.mock('../src/features/result-repairs/repair.functions', () => ({
  retryResultRepair: vi.fn<() => void>()
}));
vi.mock('@tanstack/react-router', () => ({
  Link: () => null,
  useRouter: () => ({})
}));

const diagnostics: Diagnostics = {
  jobs: [
    {
      job_id: '11111111-1111-4111-8111-111111111111',
      amendment_id: '22222222-2222-4222-8222-222222222222',
      resolution_id: null,
      proposal_id: '33333333-3333-4333-8333-333333333333',
      group_number: 1,
      kind: 'replace',
      status: 'running',
      publication: 'pending',
      projections_complete: false,
      attempt_count: 1,
      failure_code: null,
      next_attempt_at: null,
      requested_at: '2026-10-01T10:00:00.000Z',
      started_at: null,
      finished_at: null,
      committed_revision: null,
      failure_stage: null,
      retryable: false,
      stale_lease: false,
      community_id: '44444444-4444-4444-8444-444444444444'
    }
  ],
  scheduler: null
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('repair queue poll', () => {
  it('never starts a read on top of a running one', async () => {
    const onRefresh = vi.fn<() => Promise<void>>(
      () => new Promise<void>((resolve) => setTimeout(resolve, 25_000))
    );
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <ResultRepairDiagnostics
          diagnostics={diagnostics}
          scope={{ kind: 'community', communityId: 'c' }}
          onRefresh={onRefresh}
        />
      </I18nextProvider>
    );
    await act(() => vi.advanceTimersByTimeAsync(34_000));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});
