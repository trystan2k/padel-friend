import { redirect } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  emitDiagnostic,
  noteFailure,
  observeOperation,
  outsideOperation,
  recordFailure,
  runWithDiagnostics,
  traceOperation
} from '../src/lib/diagnostics.server';
import { toClientError } from '../src/lib/client-error.server';

let logged: Record<string, unknown>[];

beforeEach(() => {
  logged = [];
  const collect = (line: unknown) => {
    const parsed: unknown = JSON.parse(String(line));
    if (parsed && typeof parsed === 'object')
      logged.push(Object.fromEntries(Object.entries(parsed)));
  };
  vi.spyOn(console, 'error').mockImplementation(collect);
  vi.spyOn(console, 'info').mockImplementation(collect);
});
afterEach(() => vi.restoreAllMocks());

const request = <T>(task: () => T) => runWithDiagnostics({ kind: 'request', id: 'req-1' }, task);
const observe = <T>(task: () => Promise<T>, name = 'reviewMatchEventResult') =>
  request(() => observeOperation(name, task));
const unavailable = { status: 'error', code: 'unavailable' };

function fail(failure: string, severe = true, key = failure) {
  recordFailure(key, { failure, source: 'review_match_event_result', severe });
}

describe('fallback lines', () => {
  it.each(['57014', '55P03', 'PGRST003', 'NETWORK_ERROR'])(
    'writes every field for %s',
    async (failure) => {
      await observe(async () => {
        fail(failure);
        return unavailable;
      });
      expect(logged).toEqual([
        {
          event: 'function.fallback',
          outcome: 'failure',
          at: expect.any(String),
          requestId: 'req-1',
          operation: 'reviewMatchEventResult',
          code: 'UNAVAILABLE',
          failure,
          source: 'review_match_event_result',
          attempt: 1,
          durationMs: expect.any(Number)
        }
      ]);
    }
  );

  it.each([
    ['a returned unavailable code', unavailable, 'UNAVAILABLE'],
    ['an unavailable status', { status: 'unavailable' }, 'UNAVAILABLE'],
    ['an unavailable result', { result: 'unavailable' }, 'UNAVAILABLE'],
    ['a bare error status', { status: 'error' }, 'ERROR'],
    [
      'unreadable statistics',
      { status: 'error', code: 'INVALID_STATISTICS_RESPONSE' },
      'INVALID_STATISTICS_RESPONSE'
    ]
  ])('reports %s with no failed call as unreadable', async (_name, result, code) => {
    await observe(async () => result);
    expect(logged).toMatchObject([{ code, failure: 'UNREADABLE_RESPONSE' }]);
  });

  it.each([
    ['LEAGUE_UNAVAILABLE', 'LEAGUE_UNAVAILABLE', 'UNREADABLE_RESPONSE'],
    ['INVALID_LEAGUE_RESPONSE', 'INVALID_LEAGUE_RESPONSE', 'UNREADABLE_RESPONSE'],
    ['SERVICE_ROLE_UNAVAILABLE', 'SERVICE_ROLE_UNAVAILABLE', 'UNKNOWN'],
    ['MATCH_PHOTO_UNAVAILABLE', 'MATCH_PHOTO_UNAVAILABLE', 'UNKNOWN'],
    ['PLAYER_CLAIM_FAILED', 'PLAYER_CLAIM_FAILED', 'UNKNOWN'],
    ['relation "players" does not exist', 'INTERNAL', 'UNKNOWN']
  ])('reports a thrown %s and rethrows the same error', async (message, code, failure) => {
    const error = new Error(message);
    await expect(
      observe(async () => {
        throw error;
      })
    ).rejects.toBe(error);
    expect(logged).toMatchObject([{ code, failure }]);
  });

  it('hands back the same result object', async () => {
    const result = { ...unavailable };
    await expect(observe(async () => result)).resolves.toBe(result);
  });

  it('adds the cause to the line traceOperation already writes', async () => {
    await observe(() =>
      traceOperation(
        'result.review',
        () => ({ outcome: 'rejected', code: 'UNAVAILABLE' }),
        async () => {
          fail('57014');
          return unavailable;
        },
        { decision: 'approve' }
      )
    );
    expect(logged).toMatchObject([
      {
        event: 'result.review',
        decision: 'approve',
        code: 'UNAVAILABLE',
        operation: 'reviewMatchEventResult',
        failure: '57014'
      }
    ]);
    expect(logged).toHaveLength(1);
  });

  it('writes one line for an error traceOperation maps and throws', async () => {
    await expect(
      observe(() =>
        traceOperation(
          'match.join',
          () => ({ outcome: 'success' }),
          async () => {
            fail('57014');
            throw new Error('boom');
          }
        )
      )
    ).rejects.toThrow('OPERATION_FAILED');
    expect(logged.filter((line) => 'operation' in line)).toMatchObject([
      { event: 'match.join', code: 'INTERNAL', failure: '57014' }
    ]);
    expect(logged.map((line) => line.event)).not.toContain('function.fallback');
  });

  it.each(['42501', '22023'])(
    'keeps the one line for a later fallback after a swallowed %s rejection',
    async (state) => {
      await observe(async () => {
        fail(state, false);
        toClientError({ code: state, message: 'refused' });
        fail('57014');
        return unavailable;
      });
      expect(logged.filter((line) => 'operation' in line)).toMatchObject([
        { event: 'function.fallback', failure: '57014' }
      ]);
      expect(logged).toHaveLength(2);
    }
  );

  it.each([
    ['success', { status: 'ok' }],
    ['a full match', { status: 'error', code: 'full' }],
    ['a refusal', { status: 'error', code: 'forbidden' }],
    ['an unavailable league', { status: 'error', code: 'league_unavailable' }]
  ])('stays silent for %s, even after a rejected call', async (_name, result) => {
    await observe(async () => {
      fail('P0001', false);
      return result;
    });
    expect(logged).toEqual([]);
  });

  it.each([
    ['a database rule', new Error('LEVEL_REVIEW_RATING_UNAVAILABLE')],
    ['a domain error', new Error('FORBIDDEN')],
    ['a redirect', redirect({ to: '/login' })]
  ])('stays silent for thrown %s', async (_name, error) => {
    await expect(
      observe(async () => {
        throw error;
      })
    ).rejects.toBe(error);
    expect(logged).toEqual([]);
  });

  it('stays silent for a match that does not exist', async () => {
    await observe(async () => ({ status: 'unavailable' }), 'getMatchEvent');
    expect(logged).toEqual([]);
  });

  it('reports a missing match when a call failed', async () => {
    await observe(async () => {
      fail('PGRST116', false);
      return { status: 'unavailable' };
    }, 'getMatchEvent');
    expect(logged).toMatchObject([{ failure: 'PGRST116' }]);
  });

  it('reports a swallowed failure as partial', async () => {
    await observe(async () => {
      noteFailure(new Error('UNREADABLE_RESPONSE'));
      return { status: 'ok' };
    });
    expect(logged).toMatchObject([{ code: 'PARTIAL', failure: 'UNREADABLE_RESPONSE' }]);
  });

  it('prefers a severe failure over a later rejection or note', async () => {
    await observe(async () => {
      fail('57014');
      fail('P0001', false);
      noteFailure(new Error('boom'));
      return unavailable;
    });
    expect(logged).toMatchObject([{ failure: '57014' }]);
  });

  it('notes an unknown error as UNKNOWN', async () => {
    await observe(async () => {
      noteFailure(new Error('select * from secrets'));
      return { status: 'ok' };
    });
    expect(logged).toMatchObject([{ failure: 'UNKNOWN' }]);
  });

  it('ignores failures of work run outside the operation', async () => {
    await observe(async () => {
      await outsideOperation(async () => fail('57014'));
      return { status: 'ok' };
    });
    expect(logged).toEqual([]);
  });

  it('keeps concurrent operations of one request apart', async () => {
    await request(() =>
      Promise.all(
        [
          ['first', '57014'],
          ['second', '55P03']
        ].map(([name = '', failure = '']) =>
          observeOperation(name, async () => {
            await Promise.resolve();
            fail(failure);
            return unavailable;
          })
        )
      )
    );
    expect(logged).toMatchObject([
      { requestId: 'req-1', operation: 'first', failure: '57014' },
      { requestId: 'req-1', operation: 'second', failure: '55P03' }
    ]);
  });

  it('adds nothing to lines written outside an operation', () => {
    request(() => emitDiagnostic('push.failure', 'failure', { code: 'PUSH_FAILED' }));
    expect(logged[0]).not.toHaveProperty('operation');
  });
});
