import { describe, expect, it, vi } from 'vitest';
import type { PlayerClient } from '../src/features/player/player.server';
import type { MatchEventRpcListRow } from '../src/features/matches/match-contracts';
import { readMyMatches } from '../src/features/matches/my-matches.server';
import { makeMatchRpcListRow } from './helpers/match-fixtures';

const AS_OF = '2030-01-01T00:00:00.000Z';
const invitation = {
  id: '99999999-9999-4999-8999-999999999999',
  effective_status: 'pending' as const,
  expires_at: '2030-06-01T00:00:00Z',
  inviter_name: 'Pedro'
};
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function rows(count: number, over: Record<number, Partial<MatchEventRpcListRow>> = {}) {
  return Array.from({ length: count }, (_, index) =>
    makeMatchRpcListRow({
      event_id: uuid(index),
      cursor: `cursor-${index}`,
      as_of: AS_OF,
      caller_badge: null,
      caller_participation: null,
      ...over[index]
    })
  );
}

/** Serves `all` in pages; `failFrom` breaks every read from that page on. */
function client(all: MatchEventRpcListRow[], failFrom = Infinity) {
  const rpc = vi.fn<
    (name: string, args: { p_cursor: string; p_limit: number }) => Promise<unknown>
  >(async (_name, { p_cursor, p_limit }) => {
    const page = rpc.mock.calls.length - 1;
    if (page >= failFrom) return { data: null, error: { message: 'down' } };
    const start = p_cursor === '' ? 0 : all.findIndex((row) => row.cursor === p_cursor) + 1;
    return { data: all.slice(start, start + p_limit), error: null };
  });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a one-call test double
  return { rpc, value: { rpc } as unknown as PlayerClient };
}
const read = (double: ReturnType<typeof client>) =>
  readMyMatches(double.value, { communityId: null, asOf: AS_OF });

describe('My matches read', () => {
  it('finds an invitation and the next match on a later page', async () => {
    const double = client(
      rows(70, {
        60: { caller_invitation: invitation },
        65: { caller_participation: 'playing' }
      })
    );
    const page = await read(double);
    expect(page.reply.map((row) => row.event_id)).toEqual([uuid(60)]);
    expect(page.next?.event_id).toBe(uuid(65));
    expect(page.items).toHaveLength(20);
    expect(page.next_cursor).toBe('cursor-19');
    expect(page.as_of).toBe(AS_OF);
    expect(double.rpc).toHaveBeenCalledTimes(2);
    expect(double.rpc.mock.calls[1]?.[1]).toMatchObject({ p_cursor: 'cursor-49', p_as_of: AS_OF });
  });

  it('takes a reconfirmation as a reply and skips answered or cancelled matches', async () => {
    const page = await read(
      client(
        rows(5, {
          0: { caller_participation: 'playing', status: 'cancelled' },
          1: { caller_invitation: { ...invitation, effective_status: 'accepted' } },
          2: { caller_invitation: invitation, status: 'cancelled' },
          3: { caller_participation: 'reconfirmation_required' },
          4: { caller_participation: 'playing' }
        })
      )
    );
    expect(page.reply.map((row) => row.event_id)).toEqual([uuid(3)]);
    expect(page.next?.event_id).toBe(uuid(4));
    expect(page.next_cursor).toBeNull();
    expect(page.items[0]).not.toHaveProperty('cursor');
  });

  it('stops after four pages and offers the rest through Load more', async () => {
    const double = client(rows(260, { 230: { caller_invitation: invitation } }));
    const page = await read(double);
    expect(double.rpc).toHaveBeenCalledTimes(4);
    expect(page.reply).toEqual([]);
    expect(page.next_cursor).toBe('cursor-19');
  });

  it('keeps what was read when a later page fails, and fails on the first', async () => {
    const all = rows(70, { 10: { caller_invitation: invitation } });
    const page = await read(client(all, 1));
    expect(page.reply).toHaveLength(1);
    expect(page.items).toHaveLength(20);
    expect(page.next_cursor).toBe('cursor-19');
    await expect(read(client(all, 0))).rejects.toThrow('MATCH_LIST_UNAVAILABLE');
  });

  it('is empty without rows', async () => {
    expect(await read(client([]))).toEqual({
      reply: [],
      next: null,
      items: [],
      next_cursor: null,
      as_of: null
    });
  });
});
