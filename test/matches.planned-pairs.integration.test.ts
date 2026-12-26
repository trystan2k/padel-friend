import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eraseAccount, scalar } from './helpers/account-erasure-fixtures';
import { localSupabaseEnv, type LocalSupabaseEnv } from './helpers/local-supabase-env';
import { matchEventImmutable, withTriggersDisabled } from './helpers/trigger-state-sql';
import {
  createMatchManagementFixtures,
  type ManagementActor
} from './helpers/match-management-fixtures';
import {
  asRecord,
  fixtureSql,
  proveEventLockBarrier,
  sqlRows,
  type RpcResult
} from './helpers/match-registration-sql';
import {
  insertAcceptedRegistration,
  provisionProvisionalPlayer,
  signUpFixtureActor
} from './helpers/provisional-player-fixtures';
import { playedAt, rankedSets } from './helpers/ranked-result-fixtures';

describe('match planned pairs integration', { timeout: 300_000 }, () => {
  let f: Awaited<ReturnType<typeof createMatchManagementFixtures>>;
  let env: LocalSupabaseEnv;
  // The organizer plus eight members: two full groups and one spare.
  let players: ManagementActor[];

  beforeAll(async () => {
    const local = localSupabaseEnv();
    if (!local.env) throw new Error(local.reason);
    env = local.env;
    f = await createMatchManagementFixtures(env);
    players = [f.creator, ...(await Promise.all(Array.from({ length: 8 }, () => f.member())))];
  }, 300_000);
  afterAll(async () => {
    if (f) await f.cleanup();
  });

  /** The organizer holds the first seat; `seats` counts them. */
  const event = (
    seats = 4,
    teamMode: 'PREDEFINED_TEAMS' | 'POST_MATCH_TEAMS' = 'PREDEFINED_TEAMS'
  ) => f.event({ accepted: players.slice(1, seats), teamMode });

  const attempts = async (eventId: string, who: ManagementActor[]) =>
    Promise.all(who.map(async (player) => String(await f.latestAttemptId(eventId, player.id))));

  type Command = {
    eventId: string;
    group?: number;
    actor?: ManagementActor;
    request?: string;
  };
  /** Teams as the first two and last two of `ids`; null clears. */
  const set = (ids: string[] | null, { eventId, group = 1, actor = f.creator, request }: Command) =>
    f.rpc(actor, 'set_match_event_planned_pairs', {
      p_match_event_id: eventId,
      p_group_number: group,
      p_request_id: request ?? crypto.randomUUID(),
      ...(ids && { p_team_a: ids.slice(0, 2), p_team_b: ids.slice(2) })
    });

  /** `planned_team` of the accepted players in accepted order, as a reader sees it. */
  async function teams(eventId: string, actor = f.creator) {
    const result = await f.rpc(actor, 'list_match_event_registrations', {
      p_match_event_id: eventId
    });
    expect(result.error).toBeNull();
    return (Array.isArray(result.data) ? result.data : []).map(
      (row) => asRecord(row)['planned_team']
    );
  }
  const stored = async (eventId: string) =>
    Number(
      await scalar(
        `select count(*)::int from public.match_event_planned_pairs where match_event_id='${eventId}'`
      )
    );
  const ok = (result: RpcResult) => expect(result.error).toBeNull();
  const failure = (result: RpcResult) => result.error?.message ?? result.error?.code ?? null;
  const withdraw = async (eventId: string, player: ManagementActor) =>
    f.rpc(player, 'withdraw_match_registration', {
      p_match_event_id: eventId,
      p_attempt_id: await f.latestAttemptId(eventId, player.id),
      p_request_id: crypto.randomUUID()
    });
  const join = (eventId: string, player: ManagementActor) =>
    f.rpc(player, 'submit_match_registration', { p_match_event_id: eventId });
  const paired = ['team_a', 'team_a', 'team_b', 'team_b'];
  const none = [null, null, null, null];

  it('lets the organizer set, change and clear a split, visible like the player list', async () => {
    const e = await event();
    const ids = await attempts(e.id, players.slice(0, 4));
    expect(await teams(e.id)).toEqual(none);

    ok(await set(ids, { eventId: e.id }));
    expect(await teams(e.id)).toEqual(paired);
    ok(await set([ids[0]!, ids[2]!, ids[1]!, ids[3]!], { eventId: e.id }));
    expect(await teams(e.id)).toEqual(['team_a', 'team_b', 'team_a', 'team_b']);
    // Anyone who can read the player list sees the same pairs.
    expect(await teams(e.id, players[1])).toEqual(['team_a', 'team_b', 'team_a', 'team_b']);
    expect(await teams(e.id, players[8])).toEqual(['team_a', 'team_b', 'team_a', 'team_b']);
    // Who cannot read the player list gets no row, and so no pairs.
    const outsider = await f.actor();
    await withTriggersDisabled(
      [matchEventImmutable],
      `update public.match_events set visibility='invite_only' where id='${e.id}';`
    );
    expect(await teams(e.id, outsider)).toEqual([]);
    expect(await teams(e.id, players[1])).toHaveLength(4);

    ok(await set(null, { eventId: e.id }));
    expect(await teams(e.id)).toEqual(none);
    expect(await stored(e.id)).toBe(0);
    const audit = await sqlRows(
      `select action, after_data from public.match_event_audit_log where match_event_id='${e.id}' order by occurred_at, id`
    );
    expect(audit.map((row) => row['action'])).toEqual(['pairs_set', 'pairs_set', 'pairs_cleared']);
    // Audit payloads carry attempt ids only.
    expect(JSON.stringify(audit)).not.toContain(players[1]!.id);
    // Clearing nothing is accepted and records nothing.
    expect((await set(null, { eventId: e.id })).data).toMatchObject({ changed: false });
  });

  it('rejects everyone but the organizer and gives no direct access to the table', async () => {
    const e = await event();
    const ids = await attempts(e.id, players.slice(0, 4));
    const admin = await f.member();
    await fixtureSql(`do $$ begin alter table public.community_members disable trigger community_member_guard;
      update public.community_members set role='admin' where community_id='${f.communityId}' and user_id='${admin.id}';
      alter table public.community_members enable trigger community_member_guard; end $$;`);
    const outsider = await f.actor();
    for (const actor of [players[1]!, players[8]!, admin, outsider]) {
      expect((await set(ids, { eventId: e.id, actor })).error?.code).toBe('42501');
      expect((await set(null, { eventId: e.id, actor })).error?.code).toBe('42501');
    }
    const anonymous = await set(ids, {
      eventId: e.id,
      actor: { ...f.creator, token: env.key }
    });
    expect(anonymous.error).not.toBeNull();
    expect(await stored(e.id)).toBe(0);

    ok(await set(ids, { eventId: e.id }));
    for (const client of [f.creator.client, players[1]!.client]) {
      expect((await client.from('match_event_planned_pairs').select('*')).error?.code).toBe(
        '42501'
      );
      expect(
        (await client.from('match_event_planned_pairs').delete().eq('match_event_id', e.id)).error
          ?.code
      ).toBe('42501');
    }
    // Only the organizer is told a split was saved.
    const flags = async (actor: ManagementActor) => {
      const result = await f.rpc(actor, 'list_match_event_management_participants', {
        p_match_event_id: e.id
      });
      return (Array.isArray(result.data) ? result.data : []).map(
        (row) => asRecord(row)['has_planned_pair']
      );
    };
    expect(await flags(f.creator)).toEqual([true, true, true, true]);
    expect(await flags(admin)).toEqual([false, false, false, false]);
  });

  it('rejects wrong sizes, foreign players, uneven splits and groups that cannot be paired', async () => {
    const e = await event(9);
    const ids = await attempts(e.id, players.slice(0, 8));
    const [a, b, c, d, fifth] = ids;
    const invalid = async (teamA: string[], teamB: string[]) =>
      (
        await f.rpc(f.creator, 'set_match_event_planned_pairs', {
          p_match_event_id: e.id,
          p_group_number: 1,
          p_request_id: crypto.randomUUID(),
          p_team_a: teamA,
          p_team_b: teamB
        })
      ).error?.code;
    expect(await invalid([a!], [b!, c!, d!])).toBe('22023');
    expect(await invalid([a!, b!, c!], [d!])).toBe('22023');
    expect(await invalid([a!, b!], [c!])).toBe('22023');
    expect(await invalid([a!, a!], [c!, d!])).toBe('22023');
    expect(await invalid([a!, b!], [b!, d!])).toBe('22023');
    // A player of the other group.
    expect(failure(await set([a!, b!, c!, fifth!], { eventId: e.id }))).toBe(
      'MATCH_MANAGEMENT_STALE_ATTEMPT'
    );
    // Group 3 holds one reserve only.
    expect((await set(ids.slice(0, 4), { eventId: e.id, group: 3 })).error?.code).toBe('22023');
    const short = await event(3);
    expect((await set(null, { eventId: short.id })).error?.code).toBe('22023');

    const post = await event(4, 'POST_MATCH_TEAMS');
    expect(
      (await set(await attempts(post.id, players.slice(0, 4)), { eventId: post.id })).error?.code
    ).toBe('22023');

    const started = await event();
    const startedIds = await attempts(started.id, players.slice(0, 4));
    await f.setStarted(started.id);
    expect(failure(await set(startedIds, { eventId: started.id }))).toBe(
      'MATCH_MANAGEMENT_STARTED'
    );

    const cancelled = await event();
    const cancelledIds = await attempts(cancelled.id, players.slice(0, 4));
    ok(
      await f.rpc(f.creator, 'cancel_match_event', {
        p_match_event_id: cancelled.id,
        p_reason: 'Rain',
        p_expected_version: 1,
        p_request_id: crypto.randomUUID()
      })
    );
    expect(failure(await set(cancelledIds, { eventId: cancelled.id }))).toBe(
      'MATCH_MANAGEMENT_CANCELLED'
    );
    expect(await stored(e.id)).toBe(0);
  });

  it('shows the pairs of one group only, and replays a repeated request', async () => {
    const e = await event(8);
    const second = await attempts(e.id, players.slice(4, 8));
    const request = crypto.randomUUID();
    ok(await set(second, { eventId: e.id, group: 2, request }));
    expect(await teams(e.id)).toEqual([...none, ...paired]);
    expect((await set(second, { eventId: e.id, group: 2, request })).data).toMatchObject({
      replayed: true
    });
    // The same team in another order is the same request.
    expect(
      (
        await set([second[1]!, second[0]!, second[3]!, second[2]!], {
          eventId: e.id,
          group: 2,
          request
        })
      ).data
    ).toMatchObject({ replayed: true });
    expect(failure(await set(null, { eventId: e.id, group: 2, request }))).toBe(
      'MATCH_MANAGEMENT_IDEMPOTENCY_CONFLICT'
    );
    // A provisional player is paired like any other. Its inviter needs a profile.
    const onboarded = await f.creator.client.rpc('onboard_player', {
      p_display_name: 'Organizer',
      p_preferred_side: 'EITHER',
      p_initial_level: 3
    });
    expect(onboarded.error).toBeNull();
    const provisional = await signUpFixtureActor(env, 'pairs-provisional');
    // The guest takes a reserve seat, and the next player completes the group.
    const open = await event(2);
    await provisionProvisionalPlayer({
      userId: provisional.id,
      displayName: 'Guest Player',
      estimatedLevel: 3,
      invitedBy: f.creator.id,
      sourceEventId: open.id
    });
    await insertAcceptedRegistration(open.id, provisional.id);
    await fixtureSql(
      `update public.match_event_registration_state set next_accepted_ordinal=next_accepted_ordinal+1 where match_event_id='${open.id}';`
    );
    ok(await join(open.id, players[2]!));
    const ids = await attempts(open.id, players.slice(0, 3));
    const guest = String(await f.latestAttemptId(open.id, provisional.id));
    ok(await set([ids[0]!, ids[1]!, guest, ids[2]!], { eventId: open.id }));
    expect(await teams(open.id)).toEqual(paired);
  });

  it('never stores a split for players who left while it was being saved', async () => {
    const e = await event(5);
    const ids = await attempts(e.id, players.slice(0, 4));
    const [withdrawal, write] = await proveEventLockBarrier({
      communityId: f.communityId,
      eventId: e.id,
      rpcToken: 'match_',
      fire: () => [withdraw(e.id, players[1]!), set(ids, { eventId: e.id })]
    });
    ok(withdrawal);
    // Either order is safe: rejected when late, discarded by the departure when first.
    expect([null, 'MATCH_MANAGEMENT_STALE_ATTEMPT']).toContain(failure(write));
    expect(await teams(e.id)).toEqual(none);
  });

  it('drops a split when a player leaves, also after they return or a reserve moves up', async () => {
    const e = await event();
    ok(await set(await attempts(e.id, players.slice(0, 4)), { eventId: e.id }));
    ok(await withdraw(e.id, players[1]!));
    expect(await teams(e.id)).toEqual([null, null, null]);
    expect(await stored(e.id)).toBe(3);
    ok(await join(e.id, players[1]!));
    expect(await teams(e.id)).toEqual(none);

    const queued = await event(5);
    ok(await set(await attempts(queued.id, players.slice(0, 4)), { eventId: queued.id }));
    ok(await withdraw(queued.id, players[2]!));
    // The reserve completes the group, but the old split was for other players.
    expect(await teams(queued.id)).toEqual(none);
  });

  it('does not merge two old splits into one', async () => {
    const e = await event(8);
    ok(await set(await attempts(e.id, players.slice(0, 4)), { eventId: e.id }));
    ok(await set(await attempts(e.id, players.slice(4, 8)), { eventId: e.id, group: 2 }));
    // Leaving with one of each team: group 1 becomes 3, 4 (team B) with 5, 6 (team A).
    ok(await withdraw(e.id, players[1]!));
    ok(await withdraw(e.id, players[2]!));
    expect(await teams(e.id)).toEqual([null, null, null, null, null, null]);
  });

  it('follows reconfirmation and keeps the split through an ownership transfer', async () => {
    const e = await event();
    const ids = await attempts(e.id, players.slice(0, 4));
    ok(await set(ids, { eventId: e.id }));
    ok(
      await f.rpc(f.creator, 'transfer_match_event_ownership', {
        p_match_event_id: e.id,
        p_target_user_id: players[1]!.id,
        p_expected_version: 1,
        p_request_id: crypto.randomUUID()
      })
    );
    expect(await teams(e.id)).toEqual(paired);
    expect((await set(null, { eventId: e.id })).error?.code).toBe('42501');
    ok(
      await f.rpc(players[1]!, 'edit_match_event', {
        p_match_event_id: e.id,
        p_patch: { event_type: 'competitive' },
        p_expected_version: 2,
        p_request_id: crypto.randomUUID()
      })
    );
    // Players who must reconfirm hold no seat, so no group is full.
    expect((await teams(e.id)).filter(Boolean)).toEqual([]);

    // The same four reconfirm: their attempts did not change, so the split is theirs again.
    for (const player of players.slice(0, 4)) {
      const attempt = await f.latestAttemptId(e.id, player.id);
      expect(attempt).toBe(ids[players.indexOf(player)]);
      ok(
        await f.rpc(player, 'reconfirm_match_registration', {
          p_match_event_id: e.id,
          p_attempt_id: attempt,
          p_generation: 1,
          p_request_id: crypto.randomUUID()
        })
      );
    }
    expect(await teams(e.id)).toEqual(paired);
  });

  it('starts the result from the plan and leaves ratings and standings alone', async () => {
    const e = await event();
    const facts = () =>
      sqlRows(
        `select (select jsonb_agg(to_jsonb(g) order by g.user_id) from public.global_player_ratings g where g.user_id in (${players
          .slice(0, 4)
          .map((player) => `'${player.id}'`)
          .join(',')})) ratings,
          (select count(*) from public.player_rating_events) rating_events,
          (select count(*) from public.statistics_group_facts) statistics,
          (select count(*) from public.league_standings_snapshots) standings,
          (select count(*) from public.match_event_result_proposals where match_event_id='${e.id}') results`
      );
    const before = await facts();
    const ids = await attempts(e.id, players.slice(0, 4));
    ok(await set(ids, { eventId: e.id }));
    ok(await set(null, { eventId: e.id }));
    ok(await set(ids, { eventId: e.id }));
    expect(await facts()).toEqual(before);

    await f.setStarted(e.id);
    // The players who played differ from the plan: the submission stands, the plan is kept.
    ok(
      await f.rpc(f.creator, 'submit_match_event_result', {
        p_match_event_id: e.id,
        p_group_number: 1,
        p_teams: {
          team_a: [players[0]!.id, players[2]!.id],
          team_b: [players[1]!.id, players[3]!.id]
        },
        p_sets: rankedSets,
        p_played_local: playedAt(30).played,
        p_court_label: null,
        p_request_id: crypto.randomUUID()
      })
    );
    expect(await teams(e.id)).toEqual(paired);
  });

  it('leaves no planned pair data for an erased player or organizer', async () => {
    for (const past of [false, true]) {
      const organizer = await f.member();
      const erased = await f.member();
      const others = players.slice(1, 3);
      const e = await f.event({
        organizer,
        accepted: [erased, ...others],
        teamMode: 'PREDEFINED_TEAMS'
      });
      const ids = await attempts(e.id, [organizer, erased, ...others]);
      ok(await set(ids, { eventId: e.id, actor: organizer }));
      if (past) await f.setStarted(e.id);

      await eraseAccount(erased.id);
      const rows = () =>
        sqlRows(
          `select r.user_id::text player, p.set_by::text set_by from public.match_event_planned_pairs p
            join public.match_event_registrations r on r.id=p.registration_id where p.match_event_id='${e.id}'`
        );
      expect(await rows()).toHaveLength(3);
      expect(JSON.stringify(await rows())).not.toContain(erased.id);
      expect((await teams(e.id)).filter(Boolean)).toEqual([]);

      await eraseAccount(organizer.id);
      expect(JSON.stringify(await rows())).not.toContain(organizer.id);
    }
  });
});
