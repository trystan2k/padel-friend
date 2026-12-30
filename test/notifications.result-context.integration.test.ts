import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeResultNotificationContext } from '../src/features/notifications/notification-target';
import { eraseAccount } from './helpers/account-erasure-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { asRecord, fixtureSql, sqlRows } from './helpers/match-registration-sql';
import { processDueMatchEventResults } from './helpers/match-result-processing-fixtures';
import { setResultReviewDeadlineOffset } from './helpers/match-result-processing-fixtures';
import type { ManagementActor } from './helpers/match-management-fixtures';
import { createResultAmendmentFixtures } from './helpers/result-amendment-fixtures';
import { originalResultSets } from './helpers/result-amendment-fixtures';
import type { ConfirmedGroup } from './helpers/result-amendment-fixtures';
import { repairNow } from './helpers/result-replay-fixtures';

const environment = localSupabaseEnv();

describe.skipIf(!environment.env)(
  'result notification teams and levels',
  { timeout: 300_000 },
  () => {
    let f: Awaited<ReturnType<typeof createResultAmendmentFixtures>>;

    beforeAll(async () => {
      if (!environment.env) throw new Error(environment.reason);
      f = await createResultAmendmentFixtures(environment.env);
    });

    // The erased account is gone before cleanup, so residue of the fixture registry is expected
    // to be limited to the rows it still owns.
    afterAll(async () => {
      await f?.cleanup();
    }, 300_000);

    async function confirmedNotice(actor: ManagementActor, group: { proposalId: string }) {
      const [row] = await sqlRows(
        `select n.id::text from public.notifications n
         join public.notification_result_links l on l.notification_id=n.id
        where n.recipient_user_id='${actor.id}' and n.kind='result_confirmed'
          and l.proposal_id='${group.proposalId}' and l.proposal_version=1`
      );
      expect(row).toBeDefined();
      return String(row!['id']);
    }

    async function context(actor: ManagementActor, notificationId: string) {
      const result = await actor.client.rpc('get_my_result_notification_contexts', {
        p_notification_ids: [notificationId]
      });
      expect(result.error).toBeNull();
      expect(result.data).toHaveLength(1);
      return decodeResultNotificationContext(result.data![0]);
    }

    async function historyLevels(actor: ManagementActor, group: { proposalId: string }) {
      const history = await actor.client.rpc('get_my_rating_history', { p_limit: 50 });
      expect(history.error).toBeNull();
      const items = asRecord(history.data)['items'];
      if (!Array.isArray(items)) throw new Error('Rating history has no items');
      const item = items
        .map(asRecord)
        .find((entry) => entry['game_group_id'] === group.proposalId)!;
      return {
        level_before: Number(item['before_display_level']),
        level_after: Number(item['after_display_level'])
      };
    }

    const noLevels = { level_before: null, level_after: null, rating_pending: false };

    it('returns the caller level change as rating history shows it, and pending until rated', async () => {
      const group = await f.confirmedGroup({ competitive: true });
      const [, , opponent, other] = f.players;
      const notificationId = await confirmedNotice(opponent!, group);
      const rated = await context(opponent!, notificationId);
      expect(rated).toMatchObject({
        ...(await historyLevels(opponent!, group)),
        caller_side: 'team_b',
        rating_pending: false,
        auto_confirmed: false
      });
      expect(await context(other!, await confirmedNotice(other!, group))).toMatchObject(
        await historyLevels(other!, group)
      );
      // Another recipient's notice gives no row at all.
      const foreign = await other!.client.rpc('get_my_result_notification_contexts', {
        p_notification_ids: [notificationId]
      });
      expect(foreign.data).toEqual([]);

      await fixtureSql(`update public.statistics_participant_facts
      set rating_calc_revision=null, rating_delta=null, expected_score=null, own_team_strength=null,
        opponent_team_strength=null, before_level=null, after_level=null,
        before_reliability=null, after_reliability=null
      where game_group_id='${group.proposalId}' and user_id='${opponent!.id}'`);
      expect(await context(opponent!, notificationId)).toMatchObject({
        level_before: null,
        level_after: null,
        rating_pending: true
      });
    });

    it('returns no level for a friendly result', async () => {
      const group = await f.confirmedGroup();
      const opponent = f.players[2]!;
      expect(await context(opponent, await confirmedNotice(opponent, group))).toMatchObject(
        noLevels
      );
    });

    it('returns levels after an automatic confirmation', async () => {
      const eventId = await f.protectedEvent({ competitive: true });
      const submitted = await f.submit(eventId, { sets: originalResultSets });
      expect(submitted.error).toBeNull();
      const group = { proposalId: String(asRecord(submitted.data).proposal_id) };
      await setResultReviewDeadlineOffset(group.proposalId, 1, -60);
      await processDueMatchEventResults();
      const opponent = f.players[2]!;
      expect(await context(opponent, await confirmedNotice(opponent, group))).toMatchObject({
        ...(await historyLevels(opponent, group)),
        auto_confirmed: true
      });
    });

    it('gives an organizer who did not play the teams but no side or level', async () => {
      const eventId = await f.protectedEvent({ competitive: false });
      const submitted = await f.submit(eventId, { groupNumber: 2 });
      expect(submitted.error).toBeNull();
      const [row] = await sqlRows(
        `select id::text from public.notifications where recipient_user_id='${f.creator.id}'
        and target_id='${eventId}' and kind='result_added'`
      );
      const organizer = await context(f.creator, String(row!['id']));
      expect(organizer).toMatchObject({ caller_side: null, ...noLevels });
      expect(organizer.team_a!.map((player) => player.is_self)).toEqual([false, false]);
    });

    it('keeps a corrected result out of the older notice and asks admins about a disputed one', async () => {
      const [, , opponent, other] = f.players;
      const correct = async (group: ConfirmedGroup) => f.openCandidate(group);

      const disputed = await f.confirmedGroup({ competitive: true });
      const first = await correct(disputed);
      const rejected = await f.review(other!, disputed, first.amendmentId, first.version, {
        p_decision: 'reject',
        p_reason_code: 'SCORE_INCORRECT'
      });
      expect(rejected.error).toBeNull();
      const waiting = async (actor: ManagementActor) => {
        const result = await actor.client.rpc('get_my_notification_attention');
        expect(result.error).toBeNull();
        return (result.data ?? [])
          .filter((row) => row.target_id === disputed.eventId)
          .map((row) => row.kind);
      };
      expect(await waiting(f.creator)).toEqual(['result_disputed']);
      expect(await waiting(opponent!)).toEqual([]);

      const group = await f.confirmedGroup({ competitive: true });
      const notificationId = await confirmedNotice(opponent!, group);
      const before = await context(opponent!, notificationId);
      expect(before.level_after).not.toBeNull();
      const candidate = await correct(group);
      // Corrected teams are {p0,p2} and {p1,p3}; one approval from the other side accepts it.
      const approved = await f.review(other!, group, candidate.amendmentId, candidate.version);
      expect(approved.error).toBeNull();
      // Publication replays the rating in a queued repair job.
      expect((await repairNow(String(asRecord(approved.data)['repair_job_id']))).outcome).toBe(
        'succeeded'
      );
      const old = await context(opponent!, notificationId);
      expect(old).toMatchObject({ is_current: false, ...noLevels });
      expect(old.team_a).toEqual(before.team_a);
      expect(old.team_b).toEqual(before.team_b);
      expect(old.sets).toEqual(before.sets);
    });

    it('tells every active admin about a disputed first result, and only they can settle it', async () => {
      const former = await f.member();
      await f.promoteAdmin(former);
      await f.revokeAdmin(former);
      // Not a player of this group and not the organizer.
      const admin = f.admin;
      const [, partner, opponent] = f.players;
      const eventId = await f.protectedEvent({ competitive: false });
      const submitted = await f.submit(eventId, { sets: originalResultSets });
      expect(submitted.error).toBeNull();
      const proposalId = String(asRecord(submitted.data).proposal_id);
      const rejected = await f.rpc(opponent!, 'review_match_event_result', {
        p_proposal_id: proposalId,
        p_expected_version: 1,
        p_decision: 'reject',
        p_reason_code: 'SCORE_INCORRECT',
        p_reason_note: null,
        p_request_id: crypto.randomUUID()
      });
      expect(rejected.error).toBeNull();

      const notices = await sqlRows(
        `select n.id::text, n.recipient_user_id::text as recipient from public.notifications n
          where n.target_id='${eventId}' and n.kind='result_disputed'`
      );
      // One each: the four players (the organizer is one of them) and the two active admins.
      expect(notices.map((row) => String(row['recipient'])).sort()).toEqual(
        [...new Set([...f.players.slice(0, 4).map(({ id }) => id), f.creator.id, admin.id])].sort()
      );
      const noticeOf = (actor: ManagementActor) =>
        String(notices.find((row) => row['recipient'] === actor.id)!['id']);

      expect(await context(admin, noticeOf(admin))).toMatchObject({
        caller_can_settle: true,
        caller_side: null
      });
      expect(await context(partner!, noticeOf(partner!))).toMatchObject({
        caller_can_settle: false
      });
      const target = await admin.client
        .rpc('get_my_notification_target_v4', { p_notification_id: noticeOf(admin) })
        .single();
      expect(target.data).toMatchObject({
        target_status: 'result_available',
        match_event_id: eventId,
        result_context: { caller_can_settle: true }
      });
      const waiting = await admin.client.rpc('get_my_notification_attention');
      expect(waiting.data?.filter((row) => row.target_id === eventId)).toEqual([
        expect.objectContaining({ id: noticeOf(admin), kind: 'result_disputed' })
      ]);

      const resolved = await f.rpc(admin, 'resolve_result_dispute', {
        p_proposal_id: proposalId,
        p_expected_candidate_version: 1,
        p_decision: 'uphold',
        p_justification: 'The score is right',
        p_command_id: crypto.randomUUID()
      });
      expect(resolved.error).toBeNull();
      expect(await context(admin, noticeOf(admin))).toMatchObject({ caller_can_settle: false });
    });

    it('keeps the recipients of a disputed correction', async () => {
      const group = await f.confirmedGroup();
      await f.disputedCandidate(group);
      const notices = await sqlRows(
        `select n.recipient_user_id::text as recipient from public.notifications n
           join public.notification_result_links l on l.notification_id=n.id
          where n.kind='result_disputed' and l.proposal_id='${group.proposalId}'`
      );
      expect(notices.map((row) => String(row['recipient'])).sort()).toEqual(
        f.players
          .slice(0, 4)
          .map(({ id }) => id)
          .sort()
      );
    });

    it('gives the push of a review request its proposal as subject', async () => {
      const eventId = await f.protectedEvent({ competitive: false });
      const submitted = await f.submit(eventId, { sets: originalResultSets });
      expect(submitted.error).toBeNull();
      const proposalId = String(asRecord(submitted.data).proposal_id);
      // A device, a lease and a delivery for that notice, all rolled back.
      await fixtureSql(`begin;
      do $test$
      declare n public.notifications; s uuid := gen_random_uuid(); token uuid := gen_random_uuid(); data jsonb;
      begin
        select x.* into n from public.notifications x
          join public.notification_result_links l on l.notification_id = x.id
          where x.kind = 'result_review_needed' and l.proposal_id = '${proposalId}' limit 1;
        if n.id is null then raise exception 'no review notice'; end if;
        insert into public.notification_preferences(user_id, push_enabled) values (n.recipient_user_id, true)
          on conflict (user_id) do update set push_enabled = true, push_results = true;
        insert into public.push_subscriptions(id, user_id, endpoint, p256dh, auth, vapid_key_id, locale, created_at)
          values (s, n.recipient_user_id, 'https://fcm.googleapis.com/fcm/send/' || s, 'B' || repeat('A', 86), repeat('A', 22), 'key-1', 'en', n.created_at - interval '1 minute');
        insert into public.notification_push_jobs(notification_id) values (n.id) on conflict (notification_id) do nothing;
        update public.notification_push_jobs set status = 'leased', claim_token = token, lease_expires_at = now() + interval '1 minute' where notification_id = n.id;
        insert into public.notification_push_deliveries(notification_id, subscription_id, enrollment_created_at)
          values (n.id, s, n.created_at - interval '1 minute');
        data := public.prepare_notification_push(n.id, s, token);
        if data->>'kind' is distinct from 'result_review_needed' or data->>'subject' is distinct from '${proposalId}' then
          raise exception 'kind or subject: %', data - 'subscription';
        end if;
      end $test$; rollback;`);
    });

    it('returns a null name for an erased player', async () => {
      const group = await f.confirmedGroup();
      const [, partner, opponent] = f.players;
      const notificationId = await confirmedNotice(opponent!, group);
      await eraseAccount(partner!.id);
      const after = await context(opponent!, notificationId);
      expect(after.team_a!.map((player) => player.display_name === null)).toEqual([false, true]);
    });
  }
);
