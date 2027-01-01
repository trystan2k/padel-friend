import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from '../src/lib/supabase/database.types';
import { eraseAccount } from './helpers/account-erasure-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import {
  createMatchManagementFixtures,
  type ManagementActor
} from './helpers/match-management-fixtures';
import { asRecord, fixtureSql, sqlRows } from './helpers/match-registration-sql';

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });
const environment = localSupabaseEnv();

type Player = ManagementActor & { name: string };
type Row = Record<string, unknown>;

const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.map(asRecord) : []);

describe('answered place requests and requester eligibility', () => {
  let f: Awaited<ReturnType<typeof createMatchManagementFixtures>>;
  const members: Player[] = [];
  let guest: Player;
  let admin: Player;

  const named = async (actor: ManagementActor, name: string): Promise<Player> => {
    const result = await actor.client.rpc('onboard_player', {
      p_display_name: name,
      p_preferred_side: 'EITHER',
      p_initial_level: 3
    });
    expect(result.error).toBeNull();
    return { ...actor, name };
  };

  beforeAll(async () => {
    if (!environment.env) throw new Error('LOCAL_SUPABASE_REQUIRED');
    f = await createMatchManagementFixtures(environment.env);
    for (let index = 0; index < 8; index++)
      members.push(await named(await f.member(), `Answered Member ${index}`));
    guest = await named(await f.actor(), 'Answered Guest');
    admin = await named(await f.member(), 'Answered Admin');
    await fixtureSql(
      `update public.community_members set role='admin' where community_id='${f.communityId}' and user_id='${admin.id}';`
    );
  });
  afterAll(async () => {
    if (f) await f.cleanup();
  });

  // A level range no fixture player meets, so every member request needs an answer.
  const restricted = async () => (await f.event({ restricted: true })).id;
  const submit = async (who: ManagementActor, eventId: string) => {
    const result = await who.client.rpc('submit_match_registration', {
      p_match_event_id: eventId
    });
    expect(result.error).toBeNull();
  };
  const decide = async (eventId: string, userId: string, decision: 'approve' | 'reject') =>
    f.creator.client.rpc('decide_match_registration', {
      p_match_event_id: eventId,
      p_attempt_id: (await f.latestAttemptId(eventId, userId))!,
      p_decision: decision
    });
  const answer = async (eventId: string, userId: string, decision: 'approve' | 'reject') =>
    expect((await decide(eventId, userId, decision)).error).toBeNull();
  const queue = async (eventId: string, who: ManagementActor = f.creator) => {
    const result = await who.client.rpc('list_match_event_registration_requests', {
      p_match_event_id: eventId
    });
    expect(result.error).toBeNull();
    const [row] = rows(result.data);
    return { requests: rows(row?.['requests']), answered: rows(row?.['answered']) };
  };
  const ids = (list: Row[]) => list.map((row) => row['user_id']);
  const decidedAt = async (eventId: string, userId: string) => {
    const [row] = await sqlRows(
      `select to_jsonb(decided_at) #>> '{}' as at from public.match_event_registration_attempts
        where id='${(await f.latestAttemptId(eventId, userId))!}'`
    );
    return Date.parse(String(row!['at']));
  };
  const withdraw = async (eventId: string, who: ManagementActor) => {
    const result = await who.client.rpc('withdraw_match_registration', {
      p_match_event_id: eventId,
      p_attempt_id: (await f.latestAttemptId(eventId, who.id))!,
      p_request_id: crypto.randomUUID()
    });
    expect(result.error).toBeNull();
  };

  it('returns approved, declined and expired requests with their outcome and time, newest first', async () => {
    const eventId = await restricted();
    const [approved, declined] = [members[0]!, members[1]!];
    expect(await queue(eventId)).toEqual({ requests: [], answered: [] });
    await submit(approved, eventId);
    await submit(declined, eventId);
    await submit(guest, eventId);
    await answer(eventId, approved.id, 'approve');
    await answer(eventId, declined.id, 'reject');
    await f.setCutoff(eventId, "clock_timestamp()-interval '1 second'");
    await fixtureSql(
      `do $$ begin perform public.process_match_event_registration_cutoff('${eventId}'); end $$;`
    );

    const { requests, answered } = await queue(eventId);
    expect(requests).toEqual([]);
    expect(answered.map((row) => [row['user_id'], row['outcome']])).toEqual([
      [guest.id, 'expired'],
      [declined.id, 'rejected'],
      [approved.id, 'accepted']
    ]);
    for (const row of answered)
      expect(Date.parse(String(row['decided_at']))).toBe(
        await decidedAt(eventId, String(row['user_id']))
      );
    expect(answered[2]).toMatchObject({
      attempt_id: await f.latestAttemptId(eventId, approved.id),
      display_name: approved.name,
      display_level: 3,
      is_provisional: false,
      registration_source: 'member',
      // The cutoff left an incomplete group, which does not play.
      participation: 'reserve_not_playing',
      group_number: null,
      reserve_position: 2
    });
    expect(answered[1]).toMatchObject({
      participation: null,
      group_number: null,
      reserve_position: null
    });
  });

  it('leaves out direct joins, the organizer, and players who left or were removed', async () => {
    const open = (await f.event({ accepted: [members[0]!] })).id;
    expect(await queue(open)).toEqual({ requests: [], answered: [] });

    const eventId = await restricted();
    const [leaver, removed] = [members[1]!, members[2]!];
    for (const who of [leaver, removed]) {
      await submit(who, eventId);
      await answer(eventId, who.id, 'approve');
    }
    expect(ids((await queue(eventId)).answered)).toEqual([removed.id, leaver.id]);
    await withdraw(eventId, leaver);
    const removal = await f.creator.client.rpc('remove_match_registration', {
      p_match_event_id: eventId,
      p_target_user_id: removed.id,
      p_attempt_id: (await f.latestAttemptId(eventId, removed.id))!,
      p_reason: 'Fixture removal',
      p_request_id: crypto.randomUUID()
    });
    expect(removal.error).toBeNull();
    expect((await queue(eventId)).answered).toEqual([]);

    // Approved, left, asked again: pending only.
    await submit(leaver, eventId);
    const again = await queue(eventId);
    expect(ids(again.requests)).toEqual([leaver.id]);
    expect(again.answered).toEqual([]);
  });

  it('shows a player who asked again once, as pending, then with the latest answer', async () => {
    const eventId = await restricted();
    const player = members[0]!;
    await submit(player, eventId);
    await answer(eventId, player.id, 'reject');
    await submit(player, eventId);
    const pending = await queue(eventId);
    expect(ids(pending.requests)).toEqual([player.id]);
    expect(pending.answered).toEqual([]);
    await answer(eventId, player.id, 'approve');
    const done = await queue(eventId);
    expect(done.requests).toEqual([]);
    expect(done.answered.map((row) => [row['user_id'], row['outcome']])).toEqual([
      [player.id, 'accepted']
    ]);
  });

  it('counts an accepted invitation that needed approval as a request', async () => {
    const invitee = members[0]!;
    const event = await f.event({ restricted: true, invites: [invitee] });
    const accepted = await invitee.client.rpc('respond_match_event_invitation', {
      p_match_event_id: event.id,
      p_invitation_id: event.invites.get(invitee.id)!,
      p_response: 'accept'
    });
    expect(accepted.error).toBeNull();
    await answer(event.id, invitee.id, 'approve');
    expect(ids((await queue(event.id)).answered)).toEqual([invitee.id]);
  });

  it('keeps group and reserve places equal to the roster', async () => {
    const eventId = await restricted();
    for (const who of members) {
      await submit(who, eventId);
      await answer(eventId, who.id, 'approve');
    }
    const places = (list: Row[]) =>
      Object.fromEntries(
        list
          .filter((row) => String(row['display_name']).startsWith('Answered Member'))
          .map((row) => [
            String(row['display_name']),
            [row['participation'], row['group_number'], row['reserve_position']]
          ])
      );
    const expectRosterPlaces = async () => {
      const roster = await f.creator.client.rpc('list_match_event_registrations', {
        p_match_event_id: eventId
      });
      expect(roster.error).toBeNull();
      const answered = places((await queue(eventId)).answered);
      expect(answered).toEqual(places(rows(roster.data)));
      return answered;
    };
    const full = await expectRosterPlaces();
    expect(full[members[6]!.name]).toEqual(['playing', 2, null]);
    expect(full[members[7]!.name]).toEqual(['reserve', null, 1]);
    // A reserve moves into a group after somebody leaves.
    await withdraw(eventId, members[0]!);
    const after = await expectRosterPlaces();
    expect(after[members[7]!.name]).toEqual(['playing', 2, null]);
  });

  it('shows no place for an approved player who must reconfirm, and drops a missed one', async () => {
    const eventId = await restricted();
    const player = members[0]!;
    await submit(player, eventId);
    await answer(eventId, player.id, 'approve');
    await fixtureSql(`do $$ begin
      update public.match_event_registrations set required_generation=1, participation_status=null
        where match_event_id='${eventId}' and user_id='${player.id}';
      update public.match_event_registration_attempts set required_generation=1
        where match_event_id='${eventId}' and user_id='${player.id}';
    end $$;`);
    expect((await queue(eventId)).answered).toEqual([
      expect.objectContaining({
        outcome: 'accepted',
        participation: null,
        group_number: null,
        reserve_position: null
      })
    ]);
    await f.setCutoff(eventId, "clock_timestamp()-interval '1 second'");
    await fixtureSql(
      `do $$ begin perform public.process_match_event_registration_cutoff('${eventId}'); end $$;`
    );
    expect((await queue(eventId)).answered).toEqual([]);
  });

  it('marks a request ineligible exactly when approval fails for that reason', async () => {
    const eventId = await restricted();
    // Its own member: a membership that ended cannot be reactivated.
    const lapsed = await named(await f.member(), 'Answered Lapsed');
    const kept = members[1]!;
    for (const who of [lapsed, kept, guest]) await submit(who, eventId);
    const eligibility = async () =>
      Object.fromEntries(
        (await queue(eventId)).requests.map((row) => [String(row['user_id']), row['eligible']])
      );
    expect(await eligibility()).toEqual({ [lapsed.id]: true, [kept.id]: true, [guest.id]: true });

    const visibility = (value: string) =>
      fixtureSql(
        `update public.communities set visibility='${value}' where id='${f.communityId}';`
      );
    try {
      await fixtureSql(
        `update public.community_members set status='inactive', valid_until=clock_timestamp()
          where community_id='${f.communityId}' and user_id='${lapsed.id}';`
      );
      await visibility('private');
      expect(await eligibility()).toEqual({
        [lapsed.id]: false,
        [kept.id]: true,
        [guest.id]: false
      });
      for (const who of [lapsed, guest])
        expect((await decide(eventId, who.id, 'approve')).error?.message).toBe(
          'MATCH_REGISTRATION_REQUESTER_INELIGIBLE'
        );
      await answer(eventId, kept.id, 'approve');
    } finally {
      await visibility('public');
    }
    expect(await eligibility()).toEqual({ [lapsed.id]: false, [guest.id]: true });
  });

  it('gives nothing to a member, an admin, the requester or a visitor', async () => {
    const eventId = await restricted();
    await submit(members[0]!, eventId);
    await answer(eventId, members[0]!.id, 'reject');
    for (const who of [members[1]!, admin, members[0]!]) {
      const result = await who.client.rpc('list_match_event_registration_requests', {
        p_match_event_id: eventId
      });
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }
    const visitor = createClient<Database>(environment.env!.url, environment.env!.key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const denied = await visitor.rpc('list_match_event_registration_requests', {
      p_match_event_id: eventId
    });
    expect(denied.error?.code).toBe('42501');
    expect(denied.data).toBeNull();
  });

  it('leaves out a new organizer who had been approved', async () => {
    const eventId = await restricted();
    const successor = members[0]!;
    await submit(successor, eventId);
    await answer(eventId, successor.id, 'approve');
    const [event] = await sqlRows(
      `select version::int from public.match_events where id='${eventId}'`
    );
    const transfer = await f.creator.client.rpc('transfer_match_event_ownership', {
      p_match_event_id: eventId,
      p_target_user_id: successor.id,
      p_expected_version: Number(event!['version']),
      p_request_id: crypto.randomUUID()
    });
    expect(transfer.error).toBeNull();
    expect((await queue(eventId, successor)).answered).toEqual([]);
    expect(await queue(eventId)).toEqual({ requests: [], answered: [] });
  });

  it('shows no name and no real id for a deleted account', async () => {
    const eventId = await restricted();
    const leaving = await named(await f.actor(), 'Answered Deleted');
    await submit(leaving, eventId);
    await answer(eventId, leaving.id, 'reject');
    await eraseAccount(leaving.id);
    const { answered } = await queue(eventId);
    expect(answered).toEqual([
      expect.objectContaining({
        outcome: 'rejected',
        display_name: null,
        display_level: null,
        user_id: expect.stringMatching(/^former-[0-9a-f]{16}$/)
      })
    ]);
    expect(JSON.stringify(answered)).not.toContain(leaving.id);
  });
});
