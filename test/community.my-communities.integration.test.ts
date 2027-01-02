import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../src/lib/supabase/database.types';
import {
  decodeCommunityOverview,
  decodeMyCommunities
} from '../src/features/community/my-communities';
import { eraseAccount } from './helpers/account-erasure-fixtures';
import { assertLocalSupabaseEnvInCi, localSupabaseEnv } from './helpers/local-supabase-env';
import type { ManagementActor } from './helpers/match-management-fixtures';
import {
  createMatchFixtureCleanupRegistry,
  fixtureSql,
  registerMatchActorFixtureRows,
  registerMatchCommunityFixtureRows
} from './helpers/match-registration-sql';
import { createRankedResultFixtures, playedAt } from './helpers/ranked-result-fixtures';
import {
  insertBulkConfirmedGroups,
  rebuildCommunityStatistics
} from './helpers/statistics-bulk-history-fixtures';
import { queryTrustedSql, openDedicatedSqlConnection } from './helpers/sql-transport';

const environment = localSupabaseEnv();
const HOUR = 3_600_000;

describe('my communities and community overview', () => {
  it('requires local Supabase in CI', () => {
    expect(() => assertLocalSupabaseEnvInCi(environment.env, process.env.CI)).not.toThrow();
  });
});

describe.skipIf(!environment.env)('my communities and community overview (local Supabase)', () => {
  let kit: Awaited<ReturnType<typeof createRankedResultFixtures>>;
  const registry = createMatchFixtureCleanupRegistry('my-communities');
  const token = crypto.randomUUID().slice(0, 8);

  beforeAll(async () => {
    kit = await createRankedResultFixtures(environment.env!);
  }, 120_000);

  afterAll(async () => {
    await registry.cleanup();
    await kit?.cleanup();
  }, 120_000);

  const actor = () => kit.actor();

  async function named(displayName: string): Promise<ManagementActor> {
    const created = await actor();
    await fixtureSql(
      `insert into public.player_profiles(user_id, display_name, preferred_side)
         values ('${created.id}', '${displayName}', 'EITHER');`
    );
    return created;
  }

  async function community(
    name: string,
    admin: ManagementActor,
    visibility: 'public' | 'private' = 'private'
  ) {
    const id = crypto.randomUUID();
    registerMatchCommunityFixtureRows(registry, id);
    await fixtureSql(
      `do $$ begin
         insert into public.communities(id,name,visibility,created_by) values ('${id}','${name}','${visibility}','${admin.id}');
         insert into public.community_members(community_id,user_id,role,status) values ('${id}','${admin.id}','admin','active');
       end $$;`
    );
    return id;
  }

  const join = (communityId: string, who: ManagementActor, status: 'active' | 'pending') =>
    fixtureSql(
      `insert into public.community_members(community_id,user_id,status) values ('${communityId}','${who.id}','${status}');`
    );

  const leave = (communityId: string, who: ManagementActor) =>
    fixtureSql(
      `update public.community_members set status='inactive', valid_until=clock_timestamp()
         where community_id='${communityId}' and user_id='${who.id}' and valid_until is null;`
    );

  /** Returns the token hash, which must never come back from the function. */
  async function invite(
    communityId: string,
    invitee: ManagementActor,
    issuer: ManagementActor,
    options: { expired?: boolean; redeemed?: boolean; revoked?: boolean } = {}
  ) {
    const hash = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', '');
    await fixtureSql(
      `insert into public.community_invitations(community_id,invitee_user_id,issued_by,token_hash,created_at,expires_at,redeemed_at,revoked_at)
         values ('${communityId}','${invitee.id}','${issuer.id}','${hash}',
           now() - interval '2 days',
           now() ${options.expired ? "- interval '1 day'" : "+ interval '6 days'"},
           ${options.redeemed ? 'now()' : 'null'}, ${options.revoked ? 'now()' : 'null'});`
    );
    return hash;
  }

  async function mine(who: ManagementActor) {
    const { data, error } = await who.client.rpc('list_my_communities');
    expect(error).toBeNull();
    return decodeMyCommunities(data);
  }

  async function overview(who: ManagementActor, communityId: string) {
    const { data, error } = await who.client
      .rpc('get_community_overview', { p_community_id: communityId })
      .maybeSingle();
    expect(error).toBeNull();
    return data === null ? null : decodeCommunityOverview(data);
  }

  it('gives each player only their own memberships, requests and invitations', async () => {
    const [admin, member, pending, invited, former, outsider] = await Promise.all([
      named(`Inviting Admin ${token}`),
      actor(),
      named('Waiting Player'),
      actor(),
      actor(),
      actor()
    ]);
    const id = await community(`Hidden ${token}`, admin);
    await join(id, member, 'active');
    await join(id, pending, 'pending');
    await join(id, former, 'active');
    await leave(id, former);
    const hash = await invite(id, invited, admin);

    const own = { id, name: `Hidden ${token}` };
    expect(await mine(admin)).toEqual([
      { ...own, relation: 'member', role: 'admin', member_count: 2, pending_count: 1 }
    ]);
    expect(await mine(member)).toEqual([
      { ...own, relation: 'member', role: 'member', member_count: 2, pending_count: null }
    ]);
    // A pending member cannot read the private community itself, but is told its name.
    expect((await pending.client.from('communities').select('id').eq('id', id)).data).toEqual([]);
    expect(await mine(pending)).toEqual([
      { ...own, relation: 'requested', since: expect.any(String), days_ago: 0 }
    ]);
    expect(await mine(invited)).toEqual([
      {
        ...own,
        relation: 'invited',
        inviter_name: `Inviting Admin ${token}`,
        since: expect.any(String),
        expires_at: expect.any(String)
      }
    ]);
    expect(await mine(former)).toEqual([]);
    expect(await mine(outsider)).toEqual([]);

    // Neither the hash nor any account id, the caller's or another's, is in an answer.
    const raw = JSON.stringify((await invited.client.rpc('list_my_communities')).data);
    for (const secret of [hash, admin.id, invited.id, member.id, pending.id])
      expect(raw).not.toContain(secret);

    const anonymous = createClient<Database>(environment.env!.url, environment.env!.key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    for (const call of [
      anonymous.rpc('list_my_communities'),
      anonymous.rpc('get_community_overview', { p_community_id: id })
    ])
      expect((await call).error?.code).toBe('42501');

    expect(await overview(admin, id)).toEqual({
      name: `Hidden ${token}`,
      description: null,
      city_label: null,
      visibility: 'private',
      join_policy: 'admin_approval',
      role: 'admin',
      member_count: 2,
      active_this_week: 0,
      upcoming_count: 0,
      pending_count: 1
    });
    expect(await overview(member, id)).toMatchObject({ role: 'member', pending_count: null });
    for (const who of [pending, invited, former, outsider])
      expect(await overview(who, id)).toBeNull();
  }, 60_000);

  it('lists an invitation only while accepting it would work, with one row per community', async () => {
    const [admin, player] = await Promise.all([named(`Admin ${token}`), actor()]);
    const dead = async (
      name: string,
      options: Parameters<typeof invite>[3],
      visibility: 'public' | 'private' = 'private'
    ) => invite(await community(`${name} ${token}`, admin, visibility), player, admin, options);
    await dead('Expired', { expired: true });
    await dead('Used', { redeemed: true });
    await dead('Revoked', { revoked: true });
    await dead('Public', {}, 'public');
    const archived = await community(`Archived ${token}`, admin);
    await invite(archived, player, admin);
    await fixtureSql(`update public.communities set archived_at=now() where id='${archived}';`);
    const left = await community(`Left ${token}`, admin);
    await join(left, player, 'active');
    await leave(left, player);
    await invite(left, player, admin);
    expect(await mine(player)).toEqual([]);

    // Membership wins over request, request over invitation; ordered by lower-cased name.
    const asked = await community(`b asked ${token}`, admin);
    await invite(asked, player, admin);
    await join(asked, player, 'pending');
    const joined = await community(`C joined ${token}`, admin);
    await invite(joined, player, admin);
    await join(joined, player, 'active');
    const open = await community(`A open ${token}`, admin);
    await invite(open, player, admin);
    const rows = await mine(player);
    expect(rows.map(({ id, relation }) => [id, relation])).toEqual([
      [open, 'invited'],
      [asked, 'requested'],
      [joined, 'member']
    ]);

    // Accepting is possible only while the community is private.
    await fixtureSql(`update public.communities set visibility='public' where id='${open}';`);
    expect((await mine(player)).map(({ id }) => id)).toEqual([asked, joined]);
    await fixtureSql(`update public.communities set visibility='private' where id='${open}';`);
    expect((await mine(player)).map(({ id }) => id)).toEqual([open, asked, joined]);
  }, 60_000);

  it('names no inviter whose account is gone', async () => {
    const [admin, erased, unnamed, player] = await Promise.all([
      named(`Staying Admin ${token}`),
      named(`Leaving Admin ${token}`),
      actor(),
      actor()
    ]);
    const first = await community(`Erased inviter ${token}`, admin);
    const second = await community(`Missing profile ${token}`, admin);
    await invite(first, player, erased);
    await invite(second, player, unnamed);
    await eraseAccount(erased.id);
    // Erasure revokes the departed admin's invitation and leaves a tombstone id as its issuer.
    const rows = await mine(player);
    expect(rows).toMatchObject([{ id: second, relation: 'invited', inviter_name: null }]);
    expect(JSON.stringify(rows)).not.toContain(erased.id);
    const names = await queryTrustedSql(
      `select public.community_inviter_name(issued_by) as name
         from public.community_invitations where community_id='${first}'`
    );
    expect(names.rows).toEqual([{ name: null }]);
    // The function that reads the closed column is not open to players.
    const direct = await player.client.from('community_invitations').select('issued_by');
    expect(direct.error?.code).toBe('42501');
  }, 60_000);

  it('counts more than 50 waiting requests exactly, for admins only', async () => {
    const [admin, member] = await Promise.all([actor(), actor()]);
    await fixtureSql(
      `insert into public.player_profiles(user_id, display_name, preferred_side)
         values ('${admin.id}', 'Queue Admin', 'EITHER');`
    );
    const id = await community(`Queue ${token}`, admin);
    await join(id, member, 'active');
    const waiting = Array.from({ length: 63 }, () => crypto.randomUUID());
    for (const userId of waiting) registerMatchActorFixtureRows(registry, { id: userId });
    const values = waiting.map((userId) => `'${userId}'::uuid`).join(',');
    await fixtureSql(
      `do $$ begin
         insert into auth.users(id, email) select u, u || '@test.local' from unnest(array[${values}]) u;
         insert into public.player_profiles(user_id, display_name, preferred_side)
           select u, 'Waiting', 'EITHER' from unnest(array[${values}]) u;
         insert into public.community_members(community_id,user_id,status)
           select '${id}', u, 'pending' from unnest(array[${values}]) u;
       end $$;`
    );
    expect(await mine(admin)).toMatchObject([{ pending_count: 63, member_count: 2 }]);
    expect(await overview(admin, id)).toMatchObject({ pending_count: 63 });
    expect(await mine(member)).toMatchObject([{ pending_count: null }]);
    expect(await overview(member, id)).toMatchObject({ pending_count: null });
  }, 60_000);

  it('fails loudly above 500 communities instead of cutting the list', async () => {
    const connection = await openDedicatedSqlConnection();
    const player = await actor();
    try {
      await connection.query('begin');
      const seed = (count: number) =>
        connection.query(
          `with made as (
             insert into public.communities(name,visibility,created_by)
               select 'Bulk ' || n, 'private', '${player.id}' from generate_series(1, ${count}) n
               returning id)
           insert into public.community_members(community_id,user_id,role,status)
             select id, '${player.id}', 'admin', 'active' from made`
        );
      await connection.query(
        `select set_config('request.jwt.claims', '{"sub":"${player.id}"}', true)`
      );
      const count = 'select count(*)::int as n from public.list_my_communities()';
      await seed(500);
      expect((await connection.query(count)).rows).toEqual([{ n: 500 }]);
      await seed(1);
      // Caught in the database: an aborted transaction would refuse the rollback's own statements.
      await connection.query(
        `do $$ begin
           perform * from public.list_my_communities();
           raise exception 'NOT_LIMITED';
         exception when program_limit_exceeded then
           if sqlerrm <> 'MY_COMMUNITIES_LIMIT' then raise; end if;
         end $$`
      );
    } finally {
      await connection.query('rollback');
      await connection.close();
    }
  }, 60_000);

  it('counts as upcoming exactly the matches of the Available list', async () => {
    const creator = kit.creator;
    const players = kit.players.slice(1);
    const open = await kit.plainEvent();
    const restricted = await kit.plainEvent({ restricted: true });
    await kit.plainEvent({ inviteOnly: true });
    await kit.plainEvent({ accepted: players.slice(0, 3), capacity: 4 });
    const cutOff = await kit.plainEvent();
    await kit.setCutoff(cutOff.id, "now()-interval '1 minute'");
    const started = await kit.plainEvent();
    await kit.setStarted(started.id);
    const cancelled = await kit.plainEvent();
    const cancel = await creator.client.rpc('cancel_match_event', {
      p_match_event_id: cancelled.id,
      p_reason: 'Rain',
      p_expected_version: 1,
      p_request_id: crypto.randomUUID()
    });
    expect(cancel.error).toBeNull();

    for (const who of [creator, players[4]!]) {
      const list = await who.client.rpc('list_match_events', {
        p_entry: 'available',
        p_community_id: kit.communityId,
        p_limit: 50
      });
      expect(list.error).toBeNull();
      const ids = (list.data ?? []).map((row) => String(Reflect.get(Object(row), 'event_id')));
      expect(ids.sort()).toEqual([open.id, restricted.id].sort());
      expect((await overview(who, kit.communityId))?.upcoming_count).toBe(ids.length);
    }
  }, 60_000);

  it('counts the current members who played a confirmed result in the last 168 hours', async () => {
    const viewer = kit.players[7]!;
    const active = async () => (await overview(viewer, kit.communityId))?.active_this_week;
    const at = (hoursAgo: number) =>
      new Date(Math.floor((Date.now() - hoursAgo * HOUR) / 1000) * 1000).toISOString();
    const record = async (...hoursAgo: number[]) => {
      await insertBulkConfirmedGroups(
        kit,
        hoursAgo.map((hours) => ({ eventType: 'friendly', playedAtIso: at(hours) }))
      );
      await rebuildCommunityStatistics(kit.communityId);
    };

    // A result that still waits for approval (or is disputed) counts for nobody.
    const eventId = await kit.event(null, 'friendly');
    expect((await kit.submit(eventId, playedAt(HOUR / 1000).played)).error).toBeNull();
    await record(169);
    expect(await active()).toBe(0);

    // The same four people played twice: four, not eight.
    await record(167, 2);
    expect(await active()).toBe(4);

    // A corrected result replaces its group and counts the same people once.
    const proposal = await kit.proposalId(eventId);
    expect((await kit.correct(proposal, 1, playedAt(2 * (HOUR / 1000)).played)).error).toBeNull();
    expect((await kit.approve(proposal, 2)).error).toBeNull();
    expect(await active()).toBe(4);

    await leave(kit.communityId, kit.players[1]!);
    expect(await active()).toBe(3);
  }, 120_000);
});
