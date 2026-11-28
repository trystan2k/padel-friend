import { beforeAll, describe, expect, it } from 'vitest';
import { eraseAccount, scalar, tablesMentioning } from './helpers/account-erasure-fixtures';
import { asRecord, fixtureSql } from './helpers/match-registration-sql';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { sqlText } from './helpers/provisional-player-fixtures';
import { createRankedResultFixtures, type RankedResultKit } from './helpers/ranked-result-fixtures';

const environment = localSupabaseEnv();
const L = sqlText;
type GuardedTable =
  | 'match_events'
  | 'match_event_registrations'
  | 'match_event_invites'
  | 'match_event_audit_log'
  | 'leagues'
  | 'community_members'
  | 'community_invitations'
  | 'community_venues';

/**
 * F62: the directly readable history tables must not return the stable tombstone id of an erased participant. Identity
 * columns are closed at the column level, and rows OF a withdrawn identity are hidden from the Data API.
 */
describe.skipIf(!environment.env)(
  'Erasure: Data API identity columns',
  { timeout: 300_000 },
  () => {
    let kit: RankedResultKit;
    let eventId: string;
    let leagueId: string;
    const reader = () => kit.players[1]!;

    beforeAll(async () => {
      kit = await createRankedResultFixtures(environment.env!);
      leagueId = await kit.league();
      eventId = await kit.event(leagueId);
    });

    const denied = async (table: GuardedTable, columns: string) => {
      const result = await reader().client.from(table).select(columns);
      return [table, columns, result.error?.code ?? null];
    };

    it('closes every identity column and select(*) for the tombstone-bearing tables', async () => {
      const closed: Array<[GuardedTable, string]> = [
        ['match_events', 'created_by'],
        ['match_events', 'published_by'],
        ['match_events', 'cancelled_by'],
        ['match_events', '*'],
        ['match_event_registrations', 'removed_by'],
        ['match_event_registrations', 'resolved_by'],
        ['match_event_registrations', '*'],
        ['match_event_invites', 'invited_by'],
        ['match_event_invites', 'responded_by'],
        ['match_event_invites', 'submission_result'],
        ['match_event_audit_log', 'before_data'],
        ['match_event_audit_log', 'after_data'],
        ['leagues', 'owner_id'],
        ['leagues', 'closed_by'],
        ['leagues', 'create_input'],
        ['community_members', 'added_by'],
        ['community_members', '*'],
        ['community_invitations', 'issued_by'],
        ['community_invitations', '*'],
        ['community_venues', 'created_by'],
        ['community_venues', '*']
      ];
      for (const [table, columns] of closed)
        expect(await denied(table, columns)).toEqual([table, columns, '42501']);
    });

    it('keeps the non-identifying columns the app reads, for every flow', async () => {
      const event = await reader()
        .client.from('match_events')
        .select('id,timezone,photo_path,community_id,starts_at,status')
        .eq('id', eventId);
      expect(event.error).toBeNull();
      expect(event.data).toHaveLength(1);
      const registrations = await reader()
        .client.from('match_event_registrations')
        .select('id,match_event_id,user_id,lifecycle')
        .eq('match_event_id', eventId)
        .eq('user_id', reader().id);
      expect(registrations.error).toBeNull();
      expect(registrations.data).toHaveLength(1);
      const members = await reader()
        .client.from('community_members')
        .select('id,community_id,user_id,role,status,valid_from,valid_until,activated_at')
        .eq('user_id', reader().id);
      expect(members.error).toBeNull();
      expect(members.data?.length).toBeGreaterThan(0);
      const venues = await reader().client.from('community_venues').select('id,community_id,name');
      expect(venues.error).toBeNull();
      // The sanitized RPC readers are unaffected.
      const detail = await kit.rpc(reader(), 'get_match_event', { p_event_id: eventId });
      expect(detail.error).toBeNull();
    });

    it('hides rows of a withdrawn identity from the Data API while the history is retained', async () => {
      const subject = kit.players[3]!.id;
      const live = async (userId: string) =>
        Number(
          await scalar(
            'select count(*)::int from public.match_event_registrations where match_event_id = ' +
              L(eventId) +
              ' and user_id = ' +
              L(userId)
          )
        );
      expect(await live(subject)).toBe(1);
      await eraseAccount(subject);
      const tombstone = String(
        await scalar(
          "select r.user_id::text from public.match_event_registrations r join public.participant_identities i on i.id = r.user_id where i.state = 'withdrawn' and r.match_event_id = " +
            L(eventId)
        )
      );
      expect(await live(tombstone)).toBe(1);
      // The organizer (creator policy) sees the live registrants but never the tombstone row.
      const rows = await kit.players[0]!.client.from('match_event_registrations')
        .select('id,user_id')
        .eq('match_event_id', eventId);
      expect(rows.error).toBeNull();
      const ids = (rows.data ?? []).map((row) => row.user_id);
      expect(ids).not.toContain(tombstone);
      expect(ids).toContain(kit.players[2]!.id);
      // Community admins read membership rows directly: the withdrawn identity's row is retained but hidden.
      const memberRows = await kit.players[0]!.client.from('community_members')
        .select('id,user_id')
        .eq('community_id', kit.communityId);
      expect(memberRows.error).toBeNull();
      const memberIds = (memberRows.data ?? []).map((row) => row.user_id);
      expect(memberIds).not.toContain(tombstone);
      expect(memberIds).toContain(kit.players[2]!.id);
      expect(
        Number(
          await scalar(
            'select count(*)::int from public.community_members where user_id = ' + L(tombstone)
          )
        )
      ).toBeGreaterThan(0);
      // The retained identity is not readable through any closed column either.
      const probe = await kit.players[0]!.client.from('match_events')
        .select('created_by')
        .eq('id', eventId);
      expect(probe.error?.code).toBe('42501');
    });
  }
);

/** The community audit log is read by admins through a sanitizing RPC: no stable tombstone id, only scope-local refs. */
describe.skipIf(!environment.env)(
  'Erasure: community audit log reads',
  { timeout: 300_000 },
  () => {
    let kit: RankedResultKit;
    beforeAll(async () => {
      kit = await createRankedResultFixtures(environment.env!);
    });

    it('shows an erased admin as a scope-local ref, with no tombstone id in actor or details', async () => {
      const subject = kit.players[3]!.id;
      await fixtureSql(
        'insert into public.community_audit_log (community_id, actor_user_id, entity, entity_id, action, details) values (' +
          [
            L(kit.communityId),
            L(subject),
            "'community_members'",
            'gen_random_uuid()',
            "'UPDATE'"
          ].join(', ') +
          ", jsonb_build_object('user_id', " +
          L(subject) +
          ", 'role', 'admin', 'status', 'active'))"
      );
      await fixtureSql(
        'insert into public.community_audit_log (community_id, actor_user_id, entity, entity_id, action, details) values (' +
          [
            L(kit.communityId),
            L(kit.players[0]!.id),
            "'communities'",
            L(kit.communityId),
            "'UPDATE'"
          ].join(', ') +
          ", '{}'::jsonb)"
      );
      const read = (actor = kit.players[0]!) =>
        kit.rpc(actor, 'list_community_audit', {
          p_community_id: kit.communityId,
          p_limit: 100,
          p_offset: 0
        });
      const before = await read();
      expect(before.error).toBeNull();
      expect(JSON.stringify(before.data)).toContain(subject);

      await eraseAccount(subject);
      expect(await tablesMentioning(subject)).toEqual([]);
      const tombstone = String(
        await scalar(
          "select actor_user_id::text from public.community_audit_log where action = 'UPDATE' and entity = 'community_members' order by occurred_at desc limit 1"
        )
      );
      expect(tombstone).not.toBe(subject);

      const after = await read();
      expect(after.error).toBeNull();
      const body = JSON.stringify(after.data);
      expect(body).not.toContain(tombstone);
      expect(body).not.toContain(subject);
      const all = Array.isArray(after.data) ? after.data.map((row) => asRecord(row)) : [];
      const rows = all.filter((row) => row['entity'] === 'community_members');
      const departed = rows.find((row) => String(row['actor_user_id']).startsWith('former-'));
      expect(departed).toBeTruthy();
      expect(JSON.stringify(departed?.['details'])).toMatch(/former-[0-9a-f]{16}/);
      // Live actors keep their real id; live rows are unchanged by the sanitizing read.
      expect(all.some((row) => row['actor_user_id'] === kit.players[0]!.id)).toBe(true);

      // The identity columns are closed on the table itself; a non-admin member is denied by the RPC.
      for (const columns of ['actor_user_id', 'details', '*']) {
        const denied = await kit.players[0]!.client.from('community_audit_log')
          .select(columns)
          .eq('community_id', kit.communityId);
        expect([columns, denied.error?.code]).toEqual([columns, '42501']);
      }
      const nonAdmin = await read(kit.players[2]);
      expect(nonAdmin.error?.code).toBe('PG001');
    });
  }
);
