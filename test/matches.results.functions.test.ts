import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resultCommand, resultProposal, resultSuccess } from './helpers/match-result-fixtures';
import { observed } from './helpers/observed';
import { recordFailure } from '../src/lib/diagnostics.server';

const mocks = vi.hoisted(() => ({
  auth: vi.fn<() => Promise<unknown>>(),
  claims: vi.fn<() => Promise<unknown>>(),
  rpc: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  event: vi.fn<() => Promise<unknown>>(),
  header: vi.fn<(...args: unknown[]) => void>(),
  from: vi.fn<(...args: unknown[]) => unknown>(),
  adminRpc: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (value: unknown) => value;
    const builder = {
      validator: (fn: typeof validate) => {
        validate = fn;
        return builder;
      },
      handler: (fn: (context: { data: unknown }) => unknown) => (options: { data: unknown }) =>
        fn({ data: validate(options.data) })
    };
    return builder;
  }
}));
vi.mock('@tanstack/react-start/server', () => ({ setResponseHeader: mocks.header }));
vi.mock('../src/features/auth/auth.server', () => ({ requireAuthenticatedClient: mocks.auth }));
vi.mock('../src/lib/supabase/admin.server', () => ({
  getAdminClient: () => ({ rpc: mocks.adminRpc })
}));
import {
  correctMatchEventResult,
  getMatchEventOfficialResults,
  getMatchEventResultProposals,
  reviewMatchEventResult,
  previewMatchResultLevel,
  submitMatchEventResult
} from '../src/features/matches/match-result.functions';

const commandReceipt = {
  proposal_id: resultProposal.proposal_id,
  version: 1,
  status: 'pending',
  confirmation_id: null,
  review_deadline_at: resultProposal.review_deadline_at,
  request_id: resultCommand.request_id,
  replayed: false
};
const reviewCommand = {
  proposal_id: resultProposal.proposal_id,
  expected_version: 1,
  decision: 'approve',
  reason_code: null,
  reason_note: null,
  request_id: resultCommand.request_id
};
const correctionCommand = {
  event_id: resultCommand.event_id,
  proposal_id: resultProposal.proposal_id,
  expected_version: 1,
  teams: resultCommand.teams,
  sets: resultCommand.sets,
  played_local: resultCommand.played_local,
  court_label: null,
  request_id: resultCommand.request_id
};

describe('result server boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.claims.mockResolvedValue({
      data: { claims: { sub: resultCommand.event_id } },
      error: null
    });
    mocks.event.mockResolvedValue({ data: { timezone: 'UTC' }, error: null });
    const builder = {
      select: vi.fn<(...args: unknown[]) => unknown>().mockReturnThis(),
      eq: vi.fn<(...args: unknown[]) => unknown>().mockReturnThis(),
      maybeSingle: mocks.event
    };
    mocks.from.mockReturnValue(builder);
    mocks.auth.mockResolvedValue({
      client: { auth: { getClaims: mocks.claims }, rpc: mocks.rpc, from: mocks.from }
    });
    mocks.rpc.mockResolvedValue({ data: resultSuccess, error: null });
  });
  it('submits computed instant using DB event timezone and sets no-store', async () => {
    const result = await submitMatchEventResult({ data: resultCommand });
    expect(result).toMatchObject({
      status: 'ok',
      replayed: false,
      value: { proposal_id: resultSuccess.proposal_id }
    });
    expect(mocks.header).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(mocks.from).toHaveBeenCalledWith('match_events');
    expect(mocks.rpc).toHaveBeenCalledWith('submit_match_event_result', {
      p_match_event_id: resultCommand.event_id,
      p_group_number: 1,
      p_teams: resultCommand.teams,
      p_sets: resultCommand.sets,
      p_played_local: { ...resultCommand.played_local, instant: '2020-01-01T12:00:00.000Z' },
      p_court_label: undefined,
      p_request_id: resultCommand.request_id
    });
  });
  it('estimates the level with the same facts as a submission and fails closed', async () => {
    const { request_id: _, ...facts } = resultCommand;
    const estimate = { status: 'estimated', before: 4, after: 4.06, delta: 0.06 };
    mocks.rpc.mockResolvedValue({ data: estimate, error: null });
    expect(await previewMatchResultLevel({ data: facts })).toEqual({
      status: 'ok',
      value: estimate,
      replayed: false
    });
    expect(mocks.header).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(mocks.rpc).toHaveBeenCalledWith('preview_match_result_level', {
      p_match_event_id: facts.event_id,
      p_group_number: 1,
      p_teams: facts.teams,
      p_sets: facts.sets,
      p_played_local: { ...facts.played_local, instant: '2020-01-01T12:00:00.000Z' },
      p_court_label: undefined
    });
    for (const value of [
      { status: 'not_rated' },
      { status: 'unavailable', reason: 'later_match' }
    ]) {
      mocks.rpc.mockResolvedValue({ data: value, error: null });
      expect(await previewMatchResultLevel({ data: facts })).toMatchObject({ value });
    }
    for (const data of [
      null,
      { status: 'estimated', before: 4, after: 4.06, delta: 0 },
      { status: 'estimated', before: 4, after: 8, delta: 4 },
      { status: 'unavailable', reason: 'unknown' },
      { status: 'not_rated', delta: 0 },
      { ...estimate, other_player: 3 }
    ]) {
      mocks.rpc.mockResolvedValue({ data, error: null });
      expect(await previewMatchResultLevel({ data: facts })).toEqual({
        status: 'error',
        code: 'unavailable'
      });
    }
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'MATCH_RESULT_FORBIDDEN' }
    });
    expect(await previewMatchResultLevel({ data: facts })).toMatchObject({ code: 'forbidden' });
    expect(() => previewMatchResultLevel({ data: resultCommand })).toThrow('INVALID_REQUEST');
  });
  it('uses authoritative timezone and accepts explicit later fall-back offset', async () => {
    mocks.event.mockResolvedValue({ data: { timezone: 'America/New_York' }, error: null });
    await submitMatchEventResult({
      data: {
        ...resultCommand,
        court_label: ' Court 2 ',
        played_local: { local: '2020-11-01 01:30:00', offset_seconds: -18000 }
      }
    });
    expect(mocks.rpc.mock.calls[0]?.[1]).toMatchObject({
      p_played_local: { instant: '2020-11-01T06:30:00.000Z' },
      p_court_label: 'Court 2'
    });
  });
  it('rejects DST gap and inconsistent offset before any mutation', async () => {
    mocks.event.mockResolvedValue({ data: { timezone: 'America/New_York' }, error: null });
    for (const played_local of [
      { local: '2020-03-08 02:30:00', offset_seconds: -18000 },
      { local: '2020-11-01 01:30:00', offset_seconds: 0 }
    ])
      expect(await submitMatchEventResult({ data: { ...resultCommand, played_local } })).toEqual({
        status: 'error',
        code: 'invalid_played_at'
      });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('reads safe proposal projection and fails closed for malformed payloads', async () => {
    mocks.rpc.mockResolvedValue({ data: [resultProposal], error: null });
    expect(
      await getMatchEventResultProposals({ data: { event_id: resultCommand.event_id } })
    ).toEqual({ status: 'ok', value: [resultProposal], replayed: false });
    expect(mocks.rpc).toHaveBeenLastCalledWith('get_match_event_result_proposals', {
      p_match_event_id: resultCommand.event_id
    });
    expect(mocks.header).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    mocks.rpc.mockResolvedValue({ data: { private: true }, error: null });
    expect(
      await getMatchEventResultProposals({ data: { event_id: resultCommand.event_id } })
    ).toEqual({ status: 'error', code: 'unavailable' });
    expect(await submitMatchEventResult({ data: resultCommand })).toEqual({
      status: 'error',
      code: 'unavailable'
    });
  });
  it('reads official history through the authenticated no-store contract', async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect(
      await getMatchEventOfficialResults({ data: { event_id: resultCommand.event_id } })
    ).toEqual({ status: 'ok', value: [], replayed: false });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('get_match_event_official_results', {
      p_match_event_id: resultCommand.event_id
    });
    expect(mocks.header).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    mocks.rpc.mockResolvedValue({ data: [{ secret: true }], error: null });
    expect(
      await getMatchEventOfficialResults({ data: { event_id: resultCommand.event_id } })
    ).toEqual({ status: 'error', code: 'unavailable' });
  });
  it.each([
    ['pending', null, null],
    ['disputed', null, 'result.reject'],
    ['confirmed', resultProposal.proposal_id, 'result.confirm']
  ] as const)('records only committed result state: %s', async (status, confirmationId, event) => {
    const sink = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      mocks.rpc.mockResolvedValue({
        data: { ...commandReceipt, status, confirmation_id: confirmationId },
        error: null
      });
      await reviewMatchEventResult({
        data: {
          ...reviewCommand,
          ...(status === 'disputed' ? { decision: 'reject', reason_code: 'SCORE_INCORRECT' } : {})
        }
      });
      const logs = sink.mock.calls.map(([line]) => {
        const value: unknown = JSON.parse(String(line));
        if (
          !value ||
          typeof value !== 'object' ||
          !('event' in value) ||
          typeof value.event !== 'string'
        )
          throw new Error('Invalid event');
        return { event: value.event };
      });
      expect(
        logs
          .filter((line) => ['result.confirm', 'result.reject'].includes(line.event))
          .map((line) => line.event)
      ).toEqual(event ? [event] : []);
    } finally {
      sink.mockRestore();
    }
  });
  it('reports a rating-stage confirmation failure durably, and only that failure', async () => {
    const sink = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      mocks.adminRpc.mockResolvedValue({ data: null, error: null });
      mocks.rpc.mockResolvedValue({
        data: null,
        error: { code: 'P0001', message: 'RAW SQL TEXT', details: 'rating_projection' }
      });
      expect(await reviewMatchEventResult({ data: reviewCommand })).toMatchObject({
        status: 'error'
      });
      expect(mocks.adminRpc).toHaveBeenCalledExactlyOnceWith('record_manual_rating_failure', {
        p_proposal_id: reviewCommand.proposal_id,
        p_request_id: reviewCommand.request_id
      });

      mocks.adminRpc.mockClear();
      mocks.rpc.mockResolvedValue({
        data: null,
        error: { code: 'P0001', message: 'MATCH_RESULT_REVIEW_CONFLICT', details: null }
      });
      await reviewMatchEventResult({ data: reviewCommand });
      mocks.rpc.mockResolvedValue({ data: commandReceipt, error: null });
      await reviewMatchEventResult({ data: reviewCommand });
      expect(mocks.adminRpc).not.toHaveBeenCalled();

      // A failing evidence write never changes the command outcome nor leaks raw error text.
      mocks.rpc.mockResolvedValue({
        data: null,
        error: { code: 'P0001', message: 'RAW SQL TEXT', details: 'rating_projection' }
      });
      mocks.adminRpc.mockRejectedValue(new Error('SECRET host down'));
      await expect(reviewMatchEventResult({ data: reviewCommand })).resolves.toMatchObject({
        status: 'error'
      });
      expect(JSON.stringify(sink.mock.calls)).not.toContain('SECRET');
    } finally {
      sink.mockRestore();
    }
  });
  it('reviews and corrects through typed RPC receipts with request-scoped auth and no-store', async () => {
    mocks.rpc.mockResolvedValue({ data: commandReceipt, error: null });
    expect(await reviewMatchEventResult({ data: reviewCommand })).toMatchObject({
      status: 'ok',
      value: { status: 'pending', proposal_id: resultProposal.proposal_id }
    });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('review_match_event_result', {
      p_proposal_id: reviewCommand.proposal_id,
      p_expected_version: 1,
      p_decision: 'approve',
      p_reason_code: undefined,
      p_reason_note: undefined,
      p_request_id: reviewCommand.request_id
    });

    mocks.rpc.mockReset();
    mocks.rpc
      .mockResolvedValueOnce({ data: [resultProposal], error: null })
      .mockResolvedValueOnce({ data: commandReceipt, error: null });
    expect(await correctMatchEventResult({ data: correctionCommand })).toMatchObject({
      status: 'ok',
      value: { status: 'pending', proposal_id: resultProposal.proposal_id }
    });
    expect(mocks.rpc.mock.calls).toEqual([
      ['get_match_event_result_proposals', { p_match_event_id: correctionCommand.event_id }],
      [
        'correct_match_event_result',
        {
          p_proposal_id: correctionCommand.proposal_id,
          p_expected_version: 1,
          p_teams: correctionCommand.teams,
          p_sets: correctionCommand.sets,
          p_played_local: {
            ...correctionCommand.played_local,
            instant: '2020-01-01T12:00:00.000Z'
          },
          p_court_label: undefined,
          p_request_id: correctionCommand.request_id
        }
      ]
    ]);
    expect(mocks.header).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });
  it.each([
    { data: null, error: null },
    { data: { claims: {} }, error: null },
    { data: { claims: { sub: 'id', is_anonymous: true } }, error: null },
    { data: { claims: { sub: 'id' } }, error: { message: 'bad' } }
  ])('rechecks authentication and rejects anonymous claims %#', async (claims) => {
    mocks.claims.mockResolvedValue(claims);
    await expect(submitMatchEventResult({ data: resultCommand })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
    await expect(
      getMatchEventResultProposals({ data: { event_id: resultCommand.event_id } })
    ).rejects.toThrow('UNAUTHENTICATED');
    await expect(
      getMatchEventOfficialResults({ data: { event_id: resultCommand.event_id } })
    ).rejects.toThrow('UNAUTHENTICATED');
    await expect(reviewMatchEventResult({ data: reviewCommand })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
    await expect(correctMatchEventResult({ data: correctionCommand })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it('does not bypass requireAuthenticatedClient or validate unknown keys', async () => {
    mocks.auth.mockRejectedValue(new Error('UNAUTHENTICATED'));
    await expect(submitMatchEventResult({ data: resultCommand })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
    const invalid = { ...resultCommand, injected: true };
    expect(() => submitMatchEventResult({ data: invalid })).toThrow('INVALID_REQUEST');
    expect(() => reviewMatchEventResult({ data: { ...reviewCommand, extra: true } })).toThrow(
      'INVALID_REQUEST'
    );
    expect(() =>
      getMatchEventOfficialResults({ data: { event_id: resultCommand.event_id, extra: true } })
    ).toThrow('INVALID_REQUEST');
  });
  it('returns typed stale conflict and original idempotent replay without retry', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: {
        code: 'P0001',
        message: 'MATCH_RESULT_ACTIVE_PROPOSAL',
        details: JSON.stringify({
          active_version: 1,
          review_deadline_at: resultSuccess.review_deadline_at
        })
      }
    });
    expect(await submitMatchEventResult({ data: resultCommand })).toEqual({
      status: 'conflict',
      code: 'active_proposal',
      active_version: 1,
      review_deadline_at: resultSuccess.review_deadline_at
    });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    mocks.rpc.mockResolvedValue({ data: { ...resultSuccess, replayed: true }, error: null });
    expect(await submitMatchEventResult({ data: resultCommand })).toMatchObject({
      status: 'ok',
      replayed: true
    });
  });
  it.each([
    ['a statement timeout', '57014'],
    ['a lock timeout', '55P03'],
    ['a malformed receipt', 'UNREADABLE_RESPONSE']
  ])('logs %s apart, with the same answer', async (_name, failure) => {
    mocks.rpc.mockImplementation(async () => {
      if (failure === 'UNREADABLE_RESPONSE') return { data: { nope: true }, error: null };
      // What the client's fetch wrapper records for a failed call.
      recordFailure('review', { failure, severe: true });
      return { data: null, error: { code: failure, message: 'private database text' } };
    });
    const plain = await reviewMatchEventResult({ data: reviewCommand });
    const { value, lines } = await observed(async () =>
      reviewMatchEventResult({ data: reviewCommand })
    );
    expect(value).toEqual(plain);
    expect(value).toEqual({ status: 'error', code: 'unavailable' });
    expect(lines).toMatchObject([
      { event: 'result.review', operation: 'testOperation', code: 'UNAVAILABLE', failure }
    ]);
    expect(JSON.stringify(lines)).not.toContain('private');
  });

  it('maps read and submission errors without leaking DB copy', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'Private database internals' }
    });
    expect(
      await getMatchEventResultProposals({ data: { event_id: resultCommand.event_id } })
    ).toEqual({ status: 'error', code: 'forbidden' });
    expect(await submitMatchEventResult({ data: resultCommand })).toEqual({
      status: 'error',
      code: 'forbidden'
    });
    for (const result of [
      { data: null, error: null },
      { data: null, error: { message: 'DB failure' } }
    ]) {
      mocks.event.mockResolvedValue(result);
      expect(await submitMatchEventResult({ data: resultCommand })).toEqual({
        status: 'error',
        code: 'not_found'
      });
    }
  });
});
