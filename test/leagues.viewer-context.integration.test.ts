import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decodeLeagueFinishingPositions,
  decodeLeagueViewerContext
} from '../src/features/leagues/league-decoders';
import { decodeLeagueStandings } from '../src/features/leagues/league-standings-decoders';
import type { Database } from '../src/lib/supabase/database.types';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import type { ManagementActor } from './helpers/match-management-fixtures';
import { setResultReviewDeadlineOffset } from './helpers/match-result-processing-fixtures';
import { asRecord, fixtureSql } from './helpers/match-registration-sql';
import { sqlText } from './helpers/provisional-player-fixtures';
import {
  createRankedResultFixtures,
  playedAt,
  type RankedResultKit
} from './helpers/ranked-result-fixtures';
import {
  matchEventImmutable,
  matchEventLeagueBinding,
  withTriggersDisabled
} from './helpers/trigger-state-sql';

const environment = localSupabaseEnv();
const L = (id: string) => sqlText(id);

describe.skipIf(!environment.env)('League viewer context', { timeout: 600_000 }, () => {
  let kit: RankedResultKit;
  let outsider: ManagementActor;

  const who = (index: number) => kit.players[index]!;
  const id = (index: number) => who(index).id;

  beforeAll(async () => {
    kit = await createRankedResultFixtures(environment.env!);
    outsider = await kit.actor();
    await fixtureSql(
      `update public.communities set visibility = 'private' where id = ${L(kit.communityId)};`
    );
  });
  afterAll(async () => {
    if (kit) await kit.cleanup();
  });

  const context = async (actor: ManagementActor, leagueId: string) => {
    const response = await kit.rpc(actor, 'get_league_viewer_context', { p_league_id: leagueId });
    expect(response.error).toBeNull();
    return decodeLeagueViewerContext(response.data);
  };
  const positions = async (actor: ManagementActor) => {
    const response = await kit.rpc(actor, 'get_my_league_positions', {
      p_community_id: kit.communityId
    });
    expect(response.error).toBeNull();
    return decodeLeagueFinishingPositions(response.data);
  };
  const close = async (leagueId: string) => {
    const response = await kit.rpc(who(0), 'close_league', {
      p_league_id: leagueId,
      p_expected_version: 1
    });
    expect(response.error).toBeNull();
  };
  const confirm = async (proposalId: string, approvers: number[]) => {
    for (const index of approvers)
      expect((await kit.approve(proposalId, 1, who(index))).error).toBeNull();
  };
  const submit = async (eventId: string, groupNumber = 1) => {
    const submitted = await kit.submit(eventId, playedAt(120).played, { groupNumber });
    expect(submitted.error).toBeNull();
    return String(asRecord(submitted.data)['proposal_id']);
  };

  /** A future League match; the organizer (player 0) always holds the first seat. */
  async function match(
    leagueId: string,
    options: {
      accepted?: number[];
      capacity?: number;
      startsIn?: string;
      teamMode?: 'PREDEFINED_TEAMS';
      inviteOnly?: boolean;
      cancelled?: boolean;
    } = {}
  ) {
    const { accepted = [1, 2, 3], startsIn = '10 days', cancelled, inviteOnly, ...event } = options;
    const created = await kit.plainEvent({ ...event, accepted: accepted.map(who) });
    await withTriggersDisabled(
      [matchEventImmutable, matchEventLeagueBinding],
      // Made private after the sign-ups, so that only its players can read it.
      `update public.match_events set event_type='competitive', league_id=${L(leagueId)},
          visibility='${inviteOnly ? 'invite_only' : 'community_open'}',
          starts_at=date_trunc('day', now()) + interval '${startsIn}',
          registration_cutoff_at=date_trunc('day', now()) + interval '${startsIn}' - interval '1 day'
        where id=${L(created.id)};`
    );
    if (cancelled) await cancel(created.id);
    return created.id;
  }
  async function cancel(eventId: string) {
    const response = await kit.rpc(who(0), 'cancel_match_event', {
      p_match_event_id: eventId,
      p_expected_version: 1,
      p_request_id: crypto.randomUUID(),
      p_reason: 'Rain'
    });
    expect(response.error).toBeNull();
  }

  it('returns the next match the caller has a place in, in this League only', async () => {
    const league = await kit.league();
    const other = await kit.league();
    expect((await context(who(4), league)).next_match).toBeNull();

    await match(other, { accepted: [4], startsIn: '3 days' });
    await match(league, { accepted: [4], startsIn: '4 days', cancelled: true });
    // Five places make one group of four, so the fifth player is queued: a reserve has no match.
    await match(league, { accepted: [1, 2, 3, 4], capacity: 5, startsIn: '5 days' });
    // Already started.
    await match(league, { accepted: [4], startsIn: '-2 days' });
    expect((await context(who(4), league)).next_match).toBeNull();

    // Two matches at the same time: the id decides, the same way every time.
    const tied = [
      await match(league, { accepted: [4], startsIn: '8 days' }),
      await match(league, { accepted: [4], startsIn: '8 days' })
    ].sort();
    await match(league, { accepted: [4], startsIn: '9 days' });
    expect((await context(who(4), league)).next_match).toEqual({
      event_id: tied[0],
      starts_at: expect.any(String),
      timezone: 'UTC',
      venue_name: 'Invitation court',
      own_team: null,
      // A group still filling: the others are known, their pairs are not.
      players: [{ player_id: id(0), display_name: 'Ranked Player 1', team: null }]
    });
    // Someone who is not registered sees none of them.
    expect((await context(who(5), league)).next_match).toBeNull();
  });

  it('carries the pairs once they are set, with the ids the standings use', async () => {
    const league = await kit.league();
    const eventId = await match(league, { teamMode: 'PREDEFINED_TEAMS', inviteOnly: true });
    const attempts = await Promise.all(
      [0, 1, 2, 3].map(async (index) => String(await kit.latestAttemptId(eventId, id(index))))
    );
    const set = await kit.rpc(who(0), 'set_match_event_planned_pairs', {
      p_match_event_id: eventId,
      p_group_number: 1,
      p_request_id: crypto.randomUUID(),
      p_team_a: attempts.slice(0, 2),
      p_team_b: attempts.slice(2)
    });
    expect(set.error).toBeNull();

    const next = (await context(who(2), league)).next_match!;
    expect(next.own_team).toBe('team_b');
    expect(new Map(next.players.map((player) => [player.player_id, player.team]))).toEqual(
      new Map([
        [id(0), 'team_a'],
        [id(1), 'team_a'],
        [id(3), 'team_b']
      ])
    );
    const standings = await kit.rpc(who(2), 'get_league_standings', { p_league_id: league });
    const listed = decodeLeagueStandings(standings.data).entries.map((entry) => entry.user_id);
    for (const player of next.players) expect(listed).toContain(player.player_id);
  });

  it('counts waiting and disputed results for managers only', async () => {
    // Player 1 owns the League without being a community admin.
    const league = await kit.league({ ownerId: id(1) });
    const eventId = await kit.event(league);
    await submit(eventId, 1);
    const disputed = await submit(eventId, 2);
    const rejection = await kit.rpc(who(6), 'review_match_event_result', {
      p_proposal_id: disputed,
      p_expected_version: 1,
      p_decision: 'reject',
      p_reason_code: 'SCORE_INCORRECT',
      p_request_id: crypto.randomUUID()
    });
    expect(rejection.error).toBeNull();

    expect((await context(who(0), league)).awaiting_results).toBe(2);
    expect((await context(who(1), league)).awaiting_results).toBe(2);
    expect((await context(who(2), league)).awaiting_results).toBeNull();

    // An automatically confirmed result no longer waits.
    const confirmed = await submit(await kit.event(league));
    expect((await context(who(0), league)).awaiting_results).toBe(3);
    await setResultReviewDeadlineOffset(confirmed, 1, -60);
    await fixtureSql(
      `select public.finalize_match_event_result_locked(${L(confirmed)}::uuid, 1, 'AUTO_48H', null);`
    );
    expect((await context(who(0), league)).awaiting_results).toBe(2);
  });

  it('returns the finishing place of the latest version, and none to who did not take part', async () => {
    const league = await kit.league({ status: 'active', endMode: 'manual', endAt: null });
    const eventId = await kit.event(league);
    await confirm(await submit(eventId, 1), [2]);
    const late = await submit(eventId, 2);
    await close(league);
    const ofLeague = async (actor: ManagementActor) =>
      (await positions(actor)).filter((row) => row.league_id === league);
    expect(await ofLeague(who(2))).toEqual([{ league_id: league, position: 3 }]);
    expect((await context(who(0), league)).awaiting_results).toBe(1);

    // The late confirmation publishes version 2.
    await confirm(late, [4, 6]);
    expect(await ofLeague(who(2))).toEqual([{ league_id: league, position: 5 }]);
    expect((await context(who(2), league)).own_positions).toEqual([
      { standings_version: 2, position: 5 },
      { standings_version: 1, position: 3 }
    ]);
    // Player 4 appears from version 2 only.
    expect((await context(who(4), league)).own_positions).toEqual([
      { standings_version: 2, position: 1 }
    ]);
    expect((await context(who(0), league)).awaiting_results).toBe(0);

    const bystander = await kit.member();
    expect(await positions(bystander)).toEqual([]);
    expect((await context(bystander, league)).own_positions).toEqual([]);

    // Closed without a snapshot: no place is guessed.
    const bare = await kit.league({ status: 'closed' });
    expect((await positions(who(0))).map((row) => row.league_id)).not.toContain(bare);
  });

  it('keeps a former participant to their own facts and refuses everyone else', async () => {
    const league = await kit.league({ status: 'active', endMode: 'manual', endAt: null });
    const eventId = await kit.event(league);
    await confirm(await submit(eventId, 1), [2]);
    await match(league, { accepted: [3], startsIn: '6 days' });
    expect((await context(who(3), league)).next_match).not.toBeNull();
    await close(league);
    expect(
      (await kit.rpc(who(3), 'leave_community', { p_community_id: kit.communityId })).error
    ).toBeNull();

    expect(await context(who(3), league)).toEqual({
      league_id: league,
      next_match: null,
      awaiting_results: null,
      own_positions: [{ standings_version: 1, position: 3 }]
    });

    const refused = async (actor: ManagementActor, leagueId: string) => {
      const response = await kit.rpc(actor, 'get_league_viewer_context', { p_league_id: leagueId });
      expect(response.error).toMatchObject({ code: 'P0002', message: 'LEAGUE_NOT_FOUND' });
    };
    await refused(outsider, league);
    await refused(who(0), crypto.randomUUID());
    for (const actor of [outsider, who(3)]) {
      const response = await kit.rpc(actor, 'get_my_league_positions', {
        p_community_id: kit.communityId
      });
      expect(response.error).toMatchObject({ code: '42501', message: 'LEAGUE_FORBIDDEN' });
    }
  });

  it('refuses callers without a session', async () => {
    const anonymous = createClient<Database>(environment.env!.url, environment.env!.key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const calls = await Promise.all([
      anonymous.rpc('get_league_viewer_context', { p_league_id: crypto.randomUUID() }),
      anonymous.rpc('get_my_league_positions', { p_community_id: kit.communityId })
    ]);
    for (const { error } of calls) expect(error?.code).toBe('42501');
  });
});
