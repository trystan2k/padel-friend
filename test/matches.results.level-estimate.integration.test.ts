import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  approveArgs,
  grantPlatformAdmin,
  revokePlatformAdmin,
  submitArgs
} from './helpers/level-review-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import type { ManagementActor } from './helpers/match-management-fixtures';
import {
  asRecord,
  fixtureSql,
  sleep,
  sqlRows,
  waitForRows
} from './helpers/match-registration-sql';
import { parseResultLevelEstimate } from '../src/features/matches/result-level-estimate';
import { createMatchResultReviewFixtures } from './helpers/match-result-review-fixtures';
import {
  createRankedResultFixtures,
  playedAt,
  rankedSets,
  type RankedResultKit
} from './helpers/ranked-result-fixtures';
import { startSql } from './helpers/sql-transport';

const set = (position: number, a: number, b: number, completed = true) => ({
  position,
  team_a_games: a,
  team_b_games: b,
  completed
});
const teamAWins = rankedSets;
const teamBWins = [set(1, 4, 6), set(2, 3, 6)];
const draw = [set(1, 6, 4), set(2, 4, 6)];

type Played = ReturnType<typeof playedAt>['played'];

/** The database answer, checked by the decoder the app uses. */
function estimateOf(data: unknown) {
  const estimate = parseResultLevelEstimate(data);
  if (!estimate) throw new Error(`Unexpected estimate: ${JSON.stringify(data)}`);
  return estimate;
}

function deltaOf(estimate: ReturnType<typeof estimateOf>) {
  if (estimate.status !== 'estimated') throw new Error(`Not estimated: ${estimate.status}`);
  return estimate.delta;
}

function preview(
  kit: Pick<RankedResultKit, 'rpc' | 'teamsOf'>,
  actor: ManagementActor,
  eventId: string,
  patch: { sets?: unknown; played?: Played; groupNumber?: number } = {}
) {
  const groupNumber = patch.groupNumber ?? 1;
  return kit.rpc(actor, 'preview_match_result_level', {
    p_match_event_id: eventId,
    p_group_number: groupNumber,
    p_teams: kit.teamsOf(groupNumber),
    p_sets: patch.sets ?? teamAWins,
    p_played_local: patch.played ?? playedAt(60).played,
    p_court_label: 'Court 1'
  });
}

/** Estimates for the submitting caller, confirms the result for real and compares both. */
async function estimateThenConfirm(
  kit: RankedResultKit,
  options: { sets: unknown; secondsAgo: number; groupNumber?: number; caller?: ManagementActor }
) {
  const groupNumber = options.groupNumber ?? 1;
  const caller = options.caller ?? kit.players[0]!;
  const { played } = playedAt(options.secondsAgo);
  const eventId = await kit.event();
  const answer = await preview(kit, caller, eventId, {
    sets: options.sets,
    played,
    groupNumber
  });
  expect(answer.error).toBeNull();
  const estimate = estimateOf(answer.data);

  const submitted = await kit.rpc(caller, 'submit_match_event_result', {
    p_match_event_id: eventId,
    p_group_number: groupNumber,
    p_teams: kit.teamsOf(groupNumber),
    p_sets: options.sets,
    p_played_local: played,
    p_court_label: 'Court 1',
    p_request_id: crypto.randomUUID()
  });
  expect(submitted.error).toBeNull();
  const proposal = await kit.proposalId(eventId, groupNumber);
  const approval = await kit.approve(proposal, 1, kit.group(groupNumber)[2]);
  expect(approval.error).toBeNull();

  const [row] = await sqlRows(
    `select c.before_display_level::float8 as before, c.after_display_level::float8 as after,
            (c.after_display_level - c.before_display_level)::float8 as delta
       from public.player_rating_event_calculations c
       join public.player_rating_events e on e.id = c.rating_event_id
      where e.game_group_id = '${proposal}' and e.user_id = '${caller.id}'
      order by c.projection_revision desc limit 1`
  );
  expect(estimate).toEqual({ status: 'estimated', ...row });
  return { estimate, eventId, played };
}

describe('match result level estimate', { timeout: 180_000 }, () => {
  let kit: RankedResultKit;
  let edges: RankedResultKit;
  let unrated: Awaited<ReturnType<typeof createMatchResultReviewFixtures>>;
  let admin: ManagementActor;
  let env: NonNullable<ReturnType<typeof localSupabaseEnv>['env']>;

  beforeAll(async () => {
    const local = localSupabaseEnv();
    if (!local.env) throw new Error(local.reason);
    env = local.env;
    kit = await createRankedResultFixtures(env);
    edges = await createRankedResultFixtures(env, { levels: [7, 7, 0, 0, 0, 0, 7, 7] });
    unrated = await createMatchResultReviewFixtures(env);
    admin = await kit.member();
  }, 120_000);

  afterAll(async () => {
    if (kit) await kit.cleanup();
    if (edges) await edges.cleanup();
    if (unrated) await unrated.cleanup();
  }, 120_000);

  async function makeAdmin(world: RankedResultKit, actor: ManagementActor) {
    await fixtureSql(`do $$ begin
      alter table public.community_members disable trigger community_member_guard;
      update public.community_members set role='admin'
       where community_id='${world.communityId}' and user_id='${actor.id}';
      alter table public.community_members enable trigger community_member_guard;
    end $$;`);
  }

  it('equals the confirmed change for a draw between equals, a win, a loss and a draw', async () => {
    const equal = await estimateThenConfirm(kit, { sets: draw, secondsAgo: 36_000 });
    expect(deltaOf(equal.estimate)).toBe(0);
    const win = await estimateThenConfirm(kit, { sets: teamAWins, secondsAgo: 32_000 });
    expect(deltaOf(win.estimate)).toBeGreaterThan(0);
    const loss = await estimateThenConfirm(kit, { sets: teamBWins, secondsAgo: 28_000 });
    expect(deltaOf(loss.estimate)).toBeLessThan(0);
    await estimateThenConfirm(kit, { sets: draw, secondsAgo: 24_000 });
  });

  it('equals the confirmed change when the level is cut off at 7 and at 0', async () => {
    const top = await estimateThenConfirm(edges, { sets: teamAWins, secondsAgo: 36_000 });
    expect(top.estimate).toEqual({ status: 'estimated', before: 7, after: 7, delta: 0 });
    await makeAdmin(edges, edges.players[4]!);
    const bottom = await estimateThenConfirm(edges, {
      sets: teamBWins,
      secondsAgo: 32_000,
      groupNumber: 2,
      caller: edges.players[4]!
    });
    expect(bottom.estimate).toEqual({ status: 'estimated', before: 0, after: 0, delta: 0 });
  });

  it('is not rated for a friendly match or an incomplete result', async () => {
    const friendly = await kit.event(null, 'friendly');
    expect((await preview(kit, kit.players[0]!, friendly)).data).toEqual({ status: 'not_rated' });
    const incomplete = await kit.event();
    expect(
      (await preview(kit, kit.players[0]!, incomplete, { sets: [set(1, 3, 2, false)] })).data
    ).toEqual({ status: 'not_rated' });
  });

  it('gives no number to a caller who did not play, and nothing to anyone else', async () => {
    await makeAdmin(kit, admin);
    const eventId = await kit.event();
    for (const actor of [admin, kit.players[0]!]) {
      const groupNumber = actor === admin ? 1 : 2;
      expect((await preview(kit, actor, eventId, { groupNumber })).data).toEqual({
        status: 'unavailable',
        reason: 'not_player'
      });
    }
    // A player who is neither organizer nor admin, and a member of another community.
    for (const actor of [kit.players[1]!, edges.players[0]!]) {
      const denied = await preview(kit, actor, eventId);
      expect(denied.data).toBeNull();
      expect(denied.error?.message).toBe('MATCH_RESULT_FORBIDDEN');
    }
    const anonymous = await preview(kit, { ...kit.players[0]!, token: env.key }, eventId);
    expect(anonymous.data).toBeNull();
    expect(anonymous.error?.code).toBe('42501');
  });

  it('is unavailable for an already counted group and for an older match', async () => {
    const counted = await estimateThenConfirm(kit, { sets: teamAWins, secondsAgo: 20_000 });
    expect(
      (await preview(kit, kit.players[0]!, counted.eventId, { played: counted.played })).data
    ).toEqual({ status: 'unavailable', reason: 'already_rated' });
    const older = await kit.event();
    expect(
      (await preview(kit, kit.players[0]!, older, { played: playedAt(22_000).played })).data
    ).toEqual({ status: 'unavailable', reason: 'later_match' });
  });

  it('writes nothing and answers while the rating rows are locked', async () => {
    const eventId = await kit.event();
    const ids = kit
      .group()
      .map(({ id }) => `'${id}'`)
      .join(',');
    const snapshot = () =>
      sqlRows(`select
        (select jsonb_agg(to_jsonb(r) order by r.user_id) from public.global_player_ratings r
          where r.user_id in (${ids}))::text as ratings,
        (select count(*) from public.player_rating_events) as events,
        (select count(*) from public.player_rating_event_calculations) as calculations,
        (select count(*) from public.match_event_result_proposals) as proposals,
        (select count(*) from public.match_event_management_commands) as commands,
        (select count(*) from public.notifications) as notices,
        (select to_jsonb(c)::text from public.player_rating_projection_control c) as control`);
    const before = await snapshot();
    const holder = startSql(
      `select 1 from public.global_player_ratings where user_id in (${ids}) for update;
       select pg_sleep(60);`,
      { timeoutMs: 90_000 }
    );
    try {
      const pid = await holder.backendPid;
      await waitForRows(
        `select 1 from pg_stat_activity where pid = ${pid} and wait_event = 'PgSleep'`,
        (rows) => rows.length === 1,
        'the rating row locks to be held'
      );
      const answer = await preview(kit, kit.players[0]!, eventId);
      expect(answer.error).toBeNull();
      expect(estimateOf(answer.data).status).toBe('estimated');
    } finally {
      await holder.stop();
    }
    expect(await snapshot()).toEqual(before);
  });

  it('uses the reliability exception of an adjusted player', async (context) => {
    const [reviewer, adjusted] = [await kit.actor(), kit.players[0]!];
    await grantPlatformAdmin(reviewer.id);
    try {
      const request = await adjusted.client.rpc(
        'submit_level_review_request',
        submitArgs({ p_requested_min_level: 6, p_requested_max_level: 6.5 })
      );
      expect(request.error).toBeNull();
      const approval = await reviewer.client.rpc(
        'resolve_level_review_request',
        await approveArgs(String(asRecord(asRecord(request.data)['request'])['id']), {
          target: 6.2,
          reliability: { mode: 'reset', justification: 'Fixture reliability reset.' }
        })
      );
      expect(approval.error).toBeNull();
      // A match played before the adjustment would be recalculated around it.
      const older = await kit.event();
      expect(
        (await preview(kit, adjusted, older, { played: playedAt(19_000).played })).data
      ).toEqual({ status: 'unavailable', reason: 'later_match' });
      // The estimate reads the flag from the same helper as the projector.
      const [state] = await sqlRows(
        `select public.rating_projection_member_states(array['${adjusted.id}'::uuid])
           -> '${adjusted.id}' ->> 'exception' as exception`
      );
      expect(state).toEqual({ exception: 'true' });
      // The boundary is the decision time, or later when another suite left future matches behind.
      // No match can be played after a future boundary, so the comparison needs a fresh database.
      const [boundary] = await sqlRows(
        `select boundary_played_at > clock_timestamp() as future
           from public.player_rating_admin_adjustments where user_id = '${adjusted.id}'`
      );
      if (boundary?.['future']) context.skip('Future matches from another suite in this database');
      // Played after the decision (whole seconds), so it is counted on top of the adjusted level.
      await sleep(2000);
      const counted = await estimateThenConfirm(kit, { sets: teamBWins, secondsAgo: 0 });
      expect(counted.estimate).toMatchObject({ before: 6.2 });
      const [engine] = await sqlRows(
        `select c.rating_engine_version as version from public.player_rating_event_calculations c
           join public.player_rating_events e on e.id = c.rating_event_id
          where e.user_id = '${adjusted.id}' order by c.projection_revision desc limit 1`
      );
      expect(engine).toEqual({ version: '1.1.0' });
    } finally {
      await revokePlatformAdmin(reviewer.id);
    }
  });

  it('is unavailable when the ranked result is blocked', async () => {
    const leagueId = await kit.league({
      startAt: new Date(Date.now() + 86_400_000).toISOString(),
      endAt: new Date(Date.now() + 2 * 86_400_000).toISOString()
    });
    const eventId = await kit.event(leagueId);
    expect((await preview(kit, kit.players[0]!, eventId)).data).toEqual({
      status: 'unavailable',
      reason: 'ranked_blocked'
    });
  });

  it('is unavailable when a level is missing', async () => {
    const eventId = await unrated.protectedEvent({ competitive: true });
    const answer = await unrated.rpc(unrated.players[0]!, 'preview_match_result_level', {
      p_match_event_id: eventId,
      p_group_number: 1,
      p_teams: unrated.teamsForGroup(1),
      p_sets: teamAWins,
      p_played_local: playedAt(60).played
    });
    expect(answer.data).toEqual({ status: 'unavailable', reason: 'level_missing' });
  });

  // Last: it leaves a confirmed group that the projection has not counted.
  it('is unavailable while inactive and while a match of a player is not counted yet', async () => {
    const activate = (enabled: boolean) =>
      fixtureSql(
        `update public.player_rating_projection_control set activation_enabled = ${enabled};`
      );
    const eventId = await edges.event();
    const next = await edges.event();
    await activate(false);
    try {
      expect((await preview(edges, edges.players[0]!, eventId)).data).toEqual({
        status: 'unavailable',
        reason: 'inactive'
      });
      expect((await edges.submit(eventId, playedAt(600).played)).error).toBeNull();
      expect((await edges.approve(await edges.proposalId(eventId))).error).toBeNull();
    } finally {
      await activate(true);
    }
    expect((await preview(edges, edges.players[0]!, next)).data).toEqual({
      status: 'unavailable',
      reason: 'later_match'
    });
  });
});
