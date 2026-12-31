/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ResultCommandReceipt,
  ResultCommandResponse,
  ResultDecision,
  ResultProposal,
  ResultRejectionReason
} from '../src/features/matches/match-result-model';
import { parseResultProposals } from '../src/features/matches/match-result-model';
import { REFRESH_INTERVAL_MS, REFRESH_MIN_PAUSE_MS } from '../src/lib/authoritative-refresh';
import { useMatchResultFreshness } from '../src/features/matches/use-match-result-freshness';
import { useMatchResultReview } from '../src/features/matches/use-match-result-review';
import { isUpdateBlocked } from '../src/features/pwa/update-guard';
import { resultProposal, resultIds } from './helpers/match-result-fixtures';

type ReviewMutation = (options: {
  data: {
    proposal_id: string;
    expected_version: number;
    decision: ResultDecision;
    reason_code: ResultRejectionReason | null;
    reason_note: string | null;
    request_id: string;
  };
}) => Promise<ResultCommandResponse<ResultCommandReceipt>>;

const mocks = vi.hoisted(() => ({ review: vi.fn<ReviewMutation>() }));

vi.mock('../src/features/matches/match-result.functions', () => ({
  reviewMatchEventResult: mocks.review
}));

function proposal(overrides: Partial<ResultProposal> = {}): ResultProposal {
  const parsed = parseResultProposals([{ ...resultProposal, ...overrides }])?.[0];
  if (!parsed) throw new Error('Invalid controller fixture');
  return parsed;
}

function receipt(
  status: ResultProposal['status'] = 'pending'
): ResultCommandResponse<ResultCommandReceipt> {
  return {
    status: 'ok',
    replayed: false,
    value: {
      proposal_id: resultProposal.proposal_id,
      version: 1,
      status,
      confirmation_id: status === 'confirmed' ? resultIds[3]! : null,
      review_deadline_at: resultProposal.review_deadline_at,
      request_id: resultIds[2]!
    }
  };
}

function visible() {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  visible();
});

describe('result review mutation controller', () => {
  it('keeps request identity for explicit retries after an ambiguous failure', async () => {
    mocks.review.mockRejectedValueOnce(new Error('connection lost')).mockResolvedValue(receipt());
    const { result } = renderHook(() =>
      useMatchResultReview({
        proposal: proposal({ can_approve: true }),
        asOf: '2026-10-01T00:00:00Z',
        onRefresh: vi.fn<() => void>()
      })
    );

    await act(async () => {
      await result.current.approve();
    });
    expect(result.current.feedback).toMatchObject({
      kind: 'error',
      retryable: true,
      copy: 'pwa.offline.unconfirmed'
    });
    expect(isUpdateBlocked()).toBe(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(mocks.review).toHaveBeenCalledOnce();
    const requestId = mocks.review.mock.calls[0]?.[0].data.request_id;

    await act(async () => {
      await result.current.retry();
    });

    expect(mocks.review).toHaveBeenCalledTimes(2);
    expect(mocks.review.mock.calls[1]?.[0].data.request_id).toBe(requestId);
    expect(result.current.feedback).toMatchObject({ kind: 'recorded', decision: 'approve' });
  });

  it('does not queue a review while offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const { result } = renderHook(() =>
      useMatchResultReview({
        proposal: proposal({ can_approve: true }),
        asOf: '2026-10-01T00:00:00Z',
        onRefresh: vi.fn<() => void>()
      })
    );

    await act(async () => {
      await result.current.approve();
    });

    expect(result.current.online).toBe(false);
    expect(result.current.feedback).toEqual({ kind: 'offline' });
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it('surfaces stale conflicts and refreshes without reissuing the mutation', async () => {
    const onRefresh = vi.fn<() => void>();
    mocks.review.mockResolvedValue({
      status: 'conflict',
      code: 'stale_version',
      current_version: 2,
      current_status: 'pending'
    });
    const { result } = renderHook(() =>
      useMatchResultReview({
        proposal: proposal({ can_approve: true }),
        asOf: '2026-10-01T00:00:00Z',
        onRefresh
      })
    );

    await act(async () => {
      await result.current.approve();
    });

    expect(result.current.feedback).toMatchObject({ kind: 'stale', version: 2, status: 'pending' });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.retry();
    });
    expect(mocks.review).toHaveBeenCalledTimes(1);
  });

  it.each(['review_forbidden', 'forbidden', 'cancelled', 'not_found', 'active_proposal'] as const)(
    're-reads authoritative state after a %s rejection without reissuing the mutation',
    async (code) => {
      const onRefresh = vi.fn<() => void>();
      mocks.review.mockResolvedValue({ status: 'error', code });
      const { result } = renderHook(() =>
        useMatchResultReview({
          proposal: proposal({ can_approve: true }),
          asOf: '2026-10-01T00:00:00Z',
          onRefresh
        })
      );

      await act(async () => {
        await result.current.approve();
      });

      expect(result.current.feedback).toMatchObject({ kind: 'error', retryable: false });
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(mocks.review).toHaveBeenCalledTimes(1);
    }
  );

  it('does not re-read after a transport failure: the outcome is unknown, retry reuses its identity', async () => {
    const onRefresh = vi.fn<() => void>();
    mocks.review.mockResolvedValue({ status: 'error', code: 'unavailable' });
    const { result } = renderHook(() =>
      useMatchResultReview({
        proposal: proposal({ can_approve: true }),
        asOf: '2026-10-01T00:00:00Z',
        onRefresh
      })
    );

    await act(async () => {
      await result.current.approve();
    });

    expect(result.current.feedback).toMatchObject({ kind: 'error', retryable: true });
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('serializes duplicate clicks while a request is pending', async () => {
    let resolve!: (value: ResultCommandResponse<ResultCommandReceipt>) => void;
    mocks.review.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    const { result } = renderHook(() =>
      useMatchResultReview({
        proposal: proposal({ can_approve: true }),
        asOf: '2026-10-01T00:00:00Z',
        onRefresh: vi.fn<() => void>()
      })
    );

    await act(async () => {
      const first = result.current.approve();
      const duplicate = result.current.approve();
      expect(await duplicate).toBe(false);
      resolve(receipt());
      await first;
    });

    expect(mocks.review).toHaveBeenCalledTimes(1);
  });
});

describe('result freshness controller', () => {
  it('refreshes at the SSR-seeded deadline and cleans up its timer', async () => {
    vi.useFakeTimers();
    const asOf = '2026-10-03T11:59:58.000Z';
    vi.setSystemTime(new Date(asOf));
    const onRefresh = vi.fn<() => void>();
    const currentProposal = proposal();
    const { unmount } = renderHook(() =>
      useMatchResultFreshness({
        eventId: currentProposal.event_id,
        asOf,
        proposals: [currentProposal],
        onRefresh
      })
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_030);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('coalesces a focus, visibility, and online burst into one read plus one trailing read, then polls', async () => {
    vi.useFakeTimers();
    visible();
    const onRefresh = vi.fn<() => void>();
    const currentProposal = proposal({ status: 'pending' });
    renderHook(() =>
      useMatchResultFreshness({
        eventId: currentProposal.event_id,
        asOf: resultProposal.submitted_at,
        proposals: [currentProposal],
        onRefresh
      })
    );

    act(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REFRESH_MIN_PAUSE_MS);
    });
    expect(onRefresh).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(RESULT_POLL_INTERVAL);
    });
    expect(onRefresh).toHaveBeenCalledTimes(3);
  });

  it('keeps reading terminal proposals on the shared cadence so other clients stay converged', async () => {
    vi.useFakeTimers();
    const onRefresh = vi.fn<() => void>();
    const currentProposal = proposal({
      status: 'confirmed',
      confirmation: {
        confirmation_id: resultIds[3]!,
        source: 'AUTO_48H',
        confirmed_at: resultProposal.review_deadline_at,
        effective_at: resultProposal.review_deadline_at,
        actor_id: null
      },
      version_timeline: [
        {
          version: 1,
          status: 'confirmed',
          submitted_by: resultIds[0]!,
          submitted_by_name: 'Player',
          submitted_at: resultProposal.submitted_at,
          review_deadline_at: resultProposal.review_deadline_at,
          decisions: [],
          confirmation_id: resultIds[3]!
        }
      ]
    });
    const { unmount } = renderHook(() =>
      useMatchResultFreshness({
        eventId: currentProposal.event_id,
        asOf: resultProposal.submitted_at,
        proposals: [currentProposal],
        onRefresh
      })
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS * 2);
    });
    expect(onRefresh).toHaveBeenCalledTimes(2);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('refreshes disputed proposals on a focus and reconnect burst, then on the cadence', async () => {
    vi.useFakeTimers();
    const onRefresh = vi.fn<() => void>();
    const disputed = proposal({
      status: 'disputed',
      dispute_evidence: {
        rejector_id: resultIds[1]!,
        rejector_name: 'Player',
        reason_code: 'SCORE_INCORRECT',
        reason_note: null,
        decided_at: resultProposal.submitted_at
      },
      version_timeline: [
        {
          version: 1,
          submitted_by: resultIds[0]!,
          submitted_by_name: 'Player',
          submitted_at: resultProposal.submitted_at,
          review_deadline_at: resultProposal.review_deadline_at,
          confirmation_id: null,
          status: 'disputed',
          decisions: [
            {
              reviewer_id: resultIds[1]!,
              reviewer_name: 'Player',
              decision: 'reject',
              reason_code: 'SCORE_INCORRECT',
              reason_note: null,
              decided_at: resultProposal.submitted_at
            }
          ]
        }
      ]
    });
    renderHook(() =>
      useMatchResultFreshness({
        eventId: disputed.event_id,
        asOf: resultProposal.submitted_at,
        proposals: [disputed],
        onRefresh
      })
    );

    act(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
    });
    await act(async () => await vi.advanceTimersByTimeAsync(REFRESH_MIN_PAUSE_MS));
    expect(onRefresh).toHaveBeenCalledTimes(2);

    await act(async () => vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS));
    expect(onRefresh).toHaveBeenCalledTimes(3);
  });

  it('rebinds lifecycle refreshes when asOf changes and cleans up on unmount', async () => {
    vi.useFakeTimers();
    const onRefresh = vi.fn<() => void>();
    const disputed = proposal({
      status: 'disputed',
      dispute_evidence: {
        rejector_id: resultIds[1]!,
        rejector_name: 'Player',
        reason_code: 'SCORE_INCORRECT',
        reason_note: null,
        decided_at: resultProposal.submitted_at
      },
      version_timeline: [
        {
          version: 1,
          submitted_by: resultIds[0]!,
          submitted_by_name: 'Player',
          submitted_at: resultProposal.submitted_at,
          review_deadline_at: resultProposal.review_deadline_at,
          confirmation_id: null,
          status: 'disputed',
          decisions: [
            {
              reviewer_id: resultIds[1]!,
              reviewer_name: 'Player',
              decision: 'reject',
              reason_code: 'SCORE_INCORRECT',
              reason_note: null,
              decided_at: resultProposal.submitted_at
            }
          ]
        }
      ]
    });
    const { rerender, unmount } = renderHook(
      ({ asOf }) =>
        useMatchResultFreshness({
          eventId: disputed.event_id,
          asOf,
          proposals: [disputed],
          onRefresh
        }),
      { initialProps: { asOf: resultProposal.submitted_at } }
    );
    rerender({ asOf: '2026-10-01T12:00:01.000Z' });
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await act(async () => await vi.advanceTimersByTimeAsync(30));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await act(async () => vi.advanceTimersByTimeAsync(30));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

const RESULT_POLL_INTERVAL = REFRESH_INTERVAL_MS;
