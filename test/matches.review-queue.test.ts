import { describe, expect, it } from 'vitest';
import {
  readResultReviewQueue,
  readResultsToReview
} from '../src/features/matches/result-review-queue.server';
import { makeMatchRpcListRow } from './helpers/match-fixtures';
import { resultProposal } from './helpers/match-result-fixtures';
import { observed } from './helpers/observed';

const USER = '00000000-0000-4000-8000-0000000000a1';
const COMMUNITY = '00000000-0000-4000-8000-00000000000a';
const eventId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

type Reply = { data: unknown; error: { code?: string; message?: string } | null };

const candidate = (index: number, overrides: Record<string, unknown> = {}) =>
  makeMatchRpcListRow({
    event_id: eventId(index),
    venue_name: `Court ${index}`,
    caller_badge: 'playing',
    status: 'open',
    is_past: true,
    result_summary: {
      ...makeMatchRpcListRow().result_summary,
      expected_group_count: 1,
      pending_group_count: 1,
      results_roster_frozen: true
    },
    ...overrides
  });

/** A proposal the caller may decide, due `hours` after the fixture submission. */
const decidable = (hours: number, overrides: Record<string, unknown> = {}) => {
  const submitted = Date.parse(resultProposal.submitted_at) + hours * 3_600_000;
  const submitted_at = new Date(submitted).toISOString();
  const review_deadline_at = new Date(submitted + 48 * 3_600_000).toISOString();
  return {
    ...resultProposal,
    can_reject: true,
    submitted_at,
    review_deadline_at,
    version_timeline: [
      { ...resultProposal.version_timeline[0]!, submitted_at, review_deadline_at }
    ],
    ...overrides
  };
};

function fakeClient(list: Reply, proposals: Record<string, Reply> = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const client = {
    rpc(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      return Promise.resolve(
        name === 'list_match_events'
          ? list
          : (proposals[String(args.p_match_event_id)] ?? { data: [], error: null })
      );
    }
  };
  // Structural test double of the Supabase client: the queue only calls rpc.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { client: client as never, calls };
}
const ok = (data: unknown): Reply => ({ data, error: null });
const failed: Reply = { data: null, error: { message: 'boom' } };

describe('results waiting for the caller', () => {
  it('returns three, earliest deadline first, with the total and no player id', async () => {
    const rows = [1, 2, 3, 4].map((index) => candidate(index));
    const { client, calls } = fakeClient(
      ok(rows),
      Object.fromEntries(
        [30, 10, 20, 5].map((hours, index) => [eventId(index + 1), ok([decidable(hours)])])
      )
    );
    const result = await readResultsToReview(client, USER, null);
    expect(result).toMatchObject({ status: 'ok', total: 4, partial: false });
    if (result.status !== 'ok') return;
    expect(result.items.map((item) => item.venue_name)).toEqual(['Court 4', 'Court 2', 'Court 3']);
    expect(result.items[0]).toEqual({
      event_id: eventId(4),
      group_id: resultProposal.proposal_id,
      venue_name: 'Court 4',
      timezone: rows[3]!.timezone,
      starts_at: rows[3]!.starts_at,
      sets: resultProposal.sets,
      submitter_name: 'Player',
      deadline_at: decidable(5).review_deadline_at
    });
    expect(JSON.stringify(result)).not.toContain(resultProposal.submitted_by);
    expect(calls[0]?.args).toMatchObject({ p_entry: 'past', p_limit: 50 });
    expect(calls[0]?.args).not.toHaveProperty('p_community_id');
  });

  it('keeps only pending results the caller may approve or reject', async () => {
    const { client, calls } = fakeClient(
      ok([
        candidate(1),
        candidate(2, { caller_badge: 'reserve_not_playing' }),
        candidate(3, { status: 'cancelled' })
      ]),
      { [eventId(1)]: ok([resultProposal]) }
    );
    expect(await readResultsToReview(client, USER, COMMUNITY)).toEqual({
      status: 'ok',
      items: [],
      total: 0,
      partial: false
    });
    expect(calls[0]?.args.p_community_id).toBe(COMMUNITY);
    expect(calls).toHaveLength(2);
  });

  it('reads the games of a team B caller first', async () => {
    const [first, second] = resultProposal.teams.team_b;
    const teams = {
      ...resultProposal.teams,
      team_b: [{ ...first!, user_id: USER }, second!]
    };
    const { client } = fakeClient(ok([candidate(1)]), {
      [eventId(1)]: ok([decidable(0, { teams })])
    });
    const { reviews } = await readResultReviewQueue(client, {
      userId: USER,
      communityId: null,
      asOf: new Date().toISOString()
    });
    expect(reviews[0]?.proposals[0]?.sets).toEqual([
      { position: 1, team_a_games: 4, team_b_games: 6, completed: true }
    ]);
  });

  it('is unavailable, never empty, after a failed read', async () => {
    expect(await readResultsToReview(fakeClient(failed).client, USER, null)).toEqual({
      status: 'unavailable'
    });
    const none = fakeClient(ok([candidate(1)]), { [eventId(1)]: failed });
    expect(await readResultsToReview(none.client, USER, null)).toEqual({ status: 'unavailable' });
    const some = fakeClient(ok([candidate(1), candidate(2)]), {
      [eventId(1)]: ok([decidable(0)]),
      [eventId(2)]: failed
    });
    expect(await readResultsToReview(some.client, USER, null)).toMatchObject({
      status: 'ok',
      total: 1,
      partial: true
    });
  });

  it('notes proposals it cannot read and answers as before', async () => {
    const { client } = fakeClient(ok([candidate(1)]), { [eventId(1)]: ok('not a list') });
    const { value, lines } = await observed(() => readResultsToReview(client, USER, null));
    expect(value).toEqual({ status: 'unavailable' });
    expect(lines).toMatchObject([{ code: 'UNAVAILABLE', failure: 'UNREADABLE_RESPONSE' }]);
  });

  it('notes a list it cannot decode', async () => {
    const { lines } = await observed(() =>
      readResultsToReview(fakeClient(ok('not a list')).client, USER, null)
    );
    expect(lines).toMatchObject([{ code: 'UNAVAILABLE' }]);
  });

  it('rejects a lost session', async () => {
    const { client } = fakeClient({ data: null, error: { code: 'PGRST301' } });
    await expect(readResultsToReview(client, USER, null)).rejects.toThrow('UNAUTHENTICATED');
  });
});
