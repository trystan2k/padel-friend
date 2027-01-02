import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeCommunityEntry } from '../src/features/community/community-entry';
import type { Database } from '../src/lib/supabase/database.types';
import { eraseAccount } from './helpers/account-erasure-fixtures';
import { assertLocalSupabaseEnvInCi, localSupabaseEnv } from './helpers/local-supabase-env';
import type { ManagementActor } from './helpers/match-management-fixtures';
import {
  createMatchFixtureCleanupRegistry,
  fixtureSql,
  registerMatchCommunityFixtureRows
} from './helpers/match-registration-sql';
import { createRankedResultFixtures } from './helpers/ranked-result-fixtures';

const environment = localSupabaseEnv();

/** The whole row of an answer that says nothing. */
const unavailableRow = {
  state: 'unavailable',
  name: null,
  visibility: null,
  join_policy: null,
  member_count: null,
  inviter_name: null,
  expires_at: null,
  requested_at: null,
  via_invitation: null
};

const declined = (name: string, via_invitation: boolean) => ({
  state: 'declined',
  name,
  via_invitation
});

describe('community entry', () => {
  it('requires local Supabase in CI', () => {
    expect(() => assertLocalSupabaseEnvInCi(environment.env, process.env.CI)).not.toThrow();
  });
});

describe.skipIf(!environment.env)('community entry (local Supabase)', () => {
  let kit: Awaited<ReturnType<typeof createRankedResultFixtures>>;
  const registry = createMatchFixtureCleanupRegistry('community-entry');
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
    admin: ManagementActor,
    options: {
      visibility?: 'public' | 'private';
      policy?: 'instant' | 'admin_approval';
    } = {}
  ) {
    const id = crypto.randomUUID();
    const name = `Entry ${token} ${id.slice(0, 8)}`;
    registerMatchCommunityFixtureRows(registry, id);
    registry.register('public.notifications', { community_id: id });
    await fixtureSql(
      `do $$ begin
         insert into public.communities(id,name,visibility,join_policy,created_by)
           values ('${id}','${name}','${options.visibility ?? 'private'}','${options.policy ?? 'admin_approval'}','${admin.id}');
         insert into public.community_members(community_id,user_id,role,status) values ('${id}','${admin.id}','admin','active');
       end $$;`
    );
    return { id, name, admin };
  }

  async function invite(
    communityId: string,
    invitee: ManagementActor,
    issuer: ManagementActor,
    options: { expired?: boolean; revoked?: boolean } = {}
  ) {
    const hash = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', '');
    const id = crypto.randomUUID();
    await fixtureSql(
      `insert into public.community_invitations(id,community_id,invitee_user_id,issued_by,token_hash,created_at,expires_at,revoked_at)
         values ('${id}','${communityId}','${invitee.id}','${issuer.id}','${hash}',
           now() - interval '${options.expired ? '2 days' : '1 minute'}',
           now() ${options.expired ? "- interval '1 day'" : "+ interval '6 days'"},
           ${options.revoked ? 'now()' : 'null'});`
    );
    return id;
  }

  const revoke = (invitationId: string) =>
    fixtureSql(
      `update public.community_invitations set revoked_at = now() where id = '${invitationId}';`
    );

  async function rawEntry(who: ManagementActor, communityId: string) {
    const { data, error } = await who.client.rpc('get_my_community_entry', {
      p_community_id: communityId
    });
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    return data![0]!;
  }
  const entry = async (who: ManagementActor, communityId: string) =>
    decodeCommunityEntry(await rawEntry(who, communityId));
  const accept = (who: ManagementActor, communityId: string) =>
    who.client.rpc('accept_my_community_invitation', { p_community_id: communityId }).single();

  async function membershipId(communityId: string, who: ManagementActor) {
    const { data } = await who.client
      .from('community_members')
      .select('id')
      .eq('community_id', communityId)
      .eq('user_id', who.id)
      .is('valid_until', null)
      .single();
    return data!.id;
  }

  async function govern(
    group: { id: string; admin: ManagementActor },
    membership: string,
    action: 'approve' | 'deny' | 'remove' | 'reactivate'
  ) {
    const { error } = await group.admin.client.rpc('govern_community_member', {
      p_community_id: group.id,
      p_membership_id: membership,
      p_action: action
    });
    expect(error).toBeNull();
  }

  const leave = async (who: ManagementActor, communityId: string) =>
    expect(
      (await who.client.rpc('leave_community', { p_community_id: communityId })).error
    ).toBeNull();

  async function intervals(communityId: string, who: ManagementActor) {
    const { data } = await who.client
      .from('community_members')
      .select('status')
      .eq('community_id', communityId)
      .eq('user_id', who.id);
    return data;
  }

  async function kinds(who: ManagementActor, communityId: string) {
    const { data } = await who.client
      .from('notifications')
      .select('id,kind')
      .eq('community_id', communityId);
    return data ?? [];
  }

  const notificationCommunity = async (who: ManagementActor, notificationId: string) => {
    const { data, error } = await who.client.rpc('get_my_notification_community', {
      p_notification_id: notificationId
    });
    expect(error).toBeNull();
    return data;
  };

  it('follows an invited player from invitation to waiting to member, for that player only', async () => {
    const [admin, player, outsider] = await Promise.all([
      named(`Inviting ${token}`),
      actor(),
      actor()
    ]);
    const group = await community(admin);
    await invite(group.id, player, admin);

    expect(await entry(player, group.id)).toEqual({
      state: 'invited',
      name: group.name,
      visibility: 'private',
      join_policy: 'admin_approval',
      member_count: 1,
      inviter_name: `Inviting ${token}`,
      expires_at: expect.any(String)
    });
    expect(await rawEntry(outsider, group.id)).toEqual(unavailableRow);
    const [alert] = await kinds(player, group.id);
    expect(alert?.kind).toBe('community_invitation');
    expect(await notificationCommunity(player, alert!.id)).toBe(group.id);
    // Foreign and missing notification ids answer alike.
    expect(await notificationCommunity(outsider, alert!.id)).toBeNull();
    expect(await notificationCommunity(player, crypto.randomUUID())).toBeNull();

    const accepted = await accept(player, group.id);
    expect(accepted.data).toEqual({ community_id: group.id, status: 'pending' });
    const waiting = {
      state: 'waiting',
      name: group.name,
      visibility: 'private',
      requested_at: expect.any(String),
      via_invitation: true
    };
    expect(await entry(player, group.id)).toEqual(waiting);
    expect(await notificationCommunity(player, alert!.id)).toBe(group.id);
    expect(await rawEntry(outsider, group.id)).toEqual(unavailableRow);

    // A policy change does not approve the request that waits.
    await fixtureSql(`update public.communities set join_policy='instant' where id='${group.id}';`);
    expect(await entry(player, group.id)).toEqual(waiting);

    await govern(group, await membershipId(group.id, player), 'approve');
    expect(await entry(player, group.id)).toEqual({
      state: 'active',
      name: group.name,
      inviter_name: `Inviting ${token}`,
      via_invitation: true
    });
    expect(await entry(admin, group.id)).toEqual({
      state: 'active',
      name: group.name,
      inviter_name: null,
      via_invitation: false
    });
    const approved = (await kinds(player, group.id)).find(
      ({ kind }) => kind === 'community_membership_approved'
    );
    expect(await notificationCommunity(player, approved!.id)).toBe(group.id);

    await govern(group, await membershipId(group.id, player), 'remove');
    expect(await rawEntry(player, group.id)).toEqual(unavailableRow);
    // A removal notification is not about the entry screens.
    const removed = (await kinds(player, group.id)).find(
      ({ kind }) => kind === 'community_membership_removed'
    );
    expect(await notificationCommunity(player, removed!.id)).toBeNull();
  }, 60_000);

  it('says not approved only when somebody else closed a request that was never approved', async () => {
    const [admin, denied, withdrawn, left, unknown, outsider] = await Promise.all([
      actor(),
      actor(),
      actor(),
      actor(),
      actor(),
      actor()
    ]);
    const group = await community(admin, { visibility: 'public' });
    const join = async (who: ManagementActor) =>
      expect(
        (await who.client.rpc('join_public_community', { p_community_id: group.id })).error
      ).toBeNull();
    await join(denied);
    await join(withdrawn);
    await join(left);
    await join(unknown);
    expect(await entry(denied, group.id)).toMatchObject({
      state: 'waiting',
      visibility: 'public',
      via_invitation: false
    });

    const deniedId = await membershipId(group.id, denied);
    await govern(group, deniedId, 'deny');
    await leave(withdrawn, group.id);
    await govern(group, await membershipId(group.id, left), 'approve');
    await leave(left, group.id);
    // Closed without a session, so the audit log names no actor.
    await fixtureSql(
      `update public.community_members set status='inactive', valid_until=clock_timestamp()
         where community_id='${group.id}' and user_id='${unknown.id}';`
    );

    expect(await entry(denied, group.id)).toEqual(declined(group.name, false));
    for (const who of [withdrawn, left, unknown, outsider])
      expect(await rawEntry(who, group.id)).toEqual(unavailableRow);
    expect((await kinds(denied, group.id)).map(({ kind }) => kind)).toEqual([
      'community_membership_denied'
    ]);
    expect(await notificationCommunity(denied, (await kinds(denied, group.id))[0]!.id)).toBe(
      group.id
    );

    // A later invitation cannot be accepted, so the answer stays.
    await fixtureSql(`update public.communities set visibility='private' where id='${group.id}';`);
    await invite(group.id, denied, admin);
    expect(await entry(denied, group.id)).toEqual(declined(group.name, false));
    expect((await accept(denied, group.id)).error?.code).toBe('PJ008');

    // The old "declined" notification shows the current state after a reactivation.
    await govern(group, deniedId, 'reactivate');
    expect(await entry(denied, group.id)).toEqual({
      state: 'active',
      name: group.name,
      inviter_name: null,
      via_invitation: false
    });
  }, 60_000);

  it('keeps saying that a declined request came from an invitation', async () => {
    const [admin, player] = await Promise.all([actor(), actor()]);
    const group = await community(admin);
    await invite(group.id, player, admin);
    expect((await accept(player, group.id)).error).toBeNull();
    await govern(group, await membershipId(group.id, player), 'deny');
    expect(await entry(player, group.id)).toEqual(declined(group.name, true));
  }, 60_000);

  it('answers alike for unknown, private and every unusable invitation', async () => {
    const [admin, player, expired, used, revoked, opened, archived] = await Promise.all([
      actor(),
      actor(),
      actor(),
      actor(),
      actor(),
      actor(),
      actor()
    ]);
    const group = await community(admin, { policy: 'instant' });
    await invite(group.id, expired, admin, { expired: true });
    await invite(group.id, revoked, admin, { revoked: true });
    await invite(group.id, used, admin);
    expect((await accept(used, group.id)).error).toBeNull();
    await leave(used, group.id);

    const madePublic = await community(admin);
    await invite(madePublic.id, opened, admin);
    await fixtureSql(
      `update public.communities set visibility='public' where id='${madePublic.id}';`
    );
    const closed = await community(admin);
    await invite(closed.id, archived, admin);
    await fixtureSql(`update public.communities set archived_at=now() where id='${closed.id}';`);

    const answers = await Promise.all([
      rawEntry(player, crypto.randomUUID()),
      rawEntry(player, group.id),
      rawEntry(expired, group.id),
      rawEntry(revoked, group.id),
      rawEntry(used, group.id),
      rawEntry(opened, madePublic.id),
      rawEntry(archived, closed.id)
    ]);
    for (const answer of answers) expect(answer).toEqual(unavailableRow);

    expect((await accept(player, crypto.randomUUID())).error?.code).toBe('PJ001');
    expect((await accept(player, group.id)).error?.code).toBe('PJ001');
    expect((await accept(expired, group.id)).error?.code).toBe('PJ002');
    expect((await accept(used, group.id)).error?.code).toBe('PJ003');
    expect((await accept(revoked, group.id)).error?.code).toBe('PJ004');
    expect((await accept(opened, madePublic.id)).error?.code).toBe('PJ007');
    expect((await accept(archived, closed.id)).error).not.toBeNull();
    expect(await intervals(closed.id, archived)).toEqual([]);

    const anonymous = createClient<Database>(environment.env!.url, environment.env!.key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    for (const call of [
      anonymous.rpc('get_my_community_entry', { p_community_id: group.id }),
      anonymous.rpc('accept_my_community_invitation', { p_community_id: group.id }),
      anonymous.rpc('get_my_notification_community', { p_notification_id: group.id })
    ])
      expect((await call).error?.code).toBe('42501');
    const internal = await player.client.rpc('redeem_community_invitation', {
      p_invitation_id: crypto.randomUUID(),
      p_actor: player.id,
      p_repeatable: true
    });
    expect(internal.error?.code).toBe('42501');
  }, 60_000);

  it('creates one membership when the invitation is accepted twice at once', async () => {
    const [admin, player] = await Promise.all([actor(), actor()]);
    const group = await community(admin, { policy: 'instant' });
    await invite(group.id, player, admin);
    const success = { community_id: group.id, status: 'active' };

    const both = await Promise.all([accept(player, group.id), accept(player, group.id)]);
    expect(both.map(({ error }) => error)).toEqual([null, null]);
    expect(both.map(({ data }) => data)).toEqual([success, success]);
    expect((await accept(player, group.id)).data).toEqual(success);
    expect(await intervals(group.id, player)).toEqual([{ status: 'active' }]);
  }, 60_000);

  it('accepts the newer invitation after one expired or was revoked while the screen was open', async () => {
    const [admin, player] = await Promise.all([actor(), actor()]);
    const group = await community(admin, { policy: 'instant' });
    const first = await invite(group.id, player, admin, { expired: true });
    // An expired invitation still holds the one open slot until it is revoked.
    await revoke(first);
    const second = await invite(group.id, player, admin);
    expect((await entry(player, group.id)).state).toBe('invited');
    await revoke(second);
    expect((await accept(player, group.id)).error?.code).toBe('PJ004');

    await invite(group.id, player, admin);
    expect((await accept(player, group.id)).data).toEqual({
      community_id: group.id,
      status: 'active'
    });
  }, 60_000);

  it('names no inviter whose account is gone', async () => {
    const [admin, leaving, player] = await Promise.all([
      actor(),
      named(`Leaving ${token}`),
      actor()
    ]);
    const group = await community(admin, { policy: 'instant' });
    await invite(group.id, player, leaving);
    expect((await accept(player, group.id)).error).toBeNull();
    expect(await entry(player, group.id)).toMatchObject({ inviter_name: `Leaving ${token}` });
    await eraseAccount(leaving.id);
    // Still an invitation, although nobody can be named for it.
    expect(await entry(player, group.id)).toEqual({
      state: 'active',
      name: group.name,
      inviter_name: null,
      via_invitation: true
    });
  }, 60_000);
});
