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
