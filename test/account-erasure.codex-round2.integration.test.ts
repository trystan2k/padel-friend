import { beforeAll, describe, expect, it } from 'vitest';
import { eraseAccount, scalar, tablesMentioning } from './helpers/account-erasure-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { asRecord, fixtureSql, sqlRows } from './helpers/match-registration-sql';
import {
  processDueMatchEventResults,
  setResultReviewDeadlineOffset
} from './helpers/match-result-processing-fixtures';
import { sqlText } from './helpers/provisional-player-fixtures';
import {
  createRankedResultFixtures,
  playedAt,
  type RankedResultKit
} from './helpers/ranked-result-fixtures';

const environment = localSupabaseEnv();
const L = sqlText;
const count = async (sql: string) => Number(await scalar(sql));

/**
 * F58: an erased organizer keeps organizing past matches under the withdrawn identity. The organizer projections
 * must not hand out that stable id (it would correlate matches and recompute scope-local participant refs).
 */
describe.skipIf(!environment.env)('Erasure: organizer projections', { timeout: 300_000 }, () => {
  let kit: RankedResultKit;
  let first: string;
  let second: string;
  const organizer = () => kit.players[0]!;
  const viewer = () => kit.players[1]!;

  const detail = async (eventId: string) => {
    const read = await kit.rpc(viewer(), 'get_match_event', { p_event_id: eventId });
    if (read.error) throw new Error('get_match_event failed: ' + read.error.message);
    return asRecord(read.data);
  };
  const listed = async (eventId: string) => {
    for (const entry of ['my', 'past']) {
      const read = await kit.rpc(viewer(), 'list_match_events', {
        p_entry: entry,
        p_community_id: kit.communityId
      });
      if (read.error) throw new Error('list_match_events failed: ' + read.error.message);
      const rows = Array.isArray(read.data) ? read.data.map((row) => asRecord(row)) : [];
      const found = rows.find((row) => row['event_id'] === eventId);
      if (found) return found;
    }
    throw new Error('Event not listed: ' + eventId);
  };

  beforeAll(async () => {
    kit = await createRankedResultFixtures(environment.env!);
    first = await kit.event(null, 'friendly', false);
    second = await kit.event(null, 'friendly', false);
  });

  it('F58: a departed organizer shows a scope-local key, different per match; live organizers keep the real id', async () => {
    expect((await detail(first))['creator_id']).toBe(organizer().id);
    expect((await listed(first))['creator_id']).toBe(organizer().id);

    await eraseAccount(organizer().id);
    expect(await tablesMentioning(organizer().id)).toEqual([]);
    const tombstone = String(
      await scalar('select created_by::text from public.match_events where id = ' + L(first))
    );
    expect(tombstone).not.toBe(organizer().id);

    const detailA = await detail(first);
    const detailB = await detail(second);
    const listA = await listed(first);
    const listB = await listed(second);
    for (const payload of [detailA, detailB, listA, listB])
      expect(JSON.stringify(payload)).not.toContain(tombstone);
    expect(String(detailA['creator_id'])).toMatch(/^former-[0-9a-f]{16}$/);
    // Same departed organizer, two matches: the keys differ, so matches cannot be correlated.
    expect(detailA['creator_id']).not.toBe(detailB['creator_id']);
    expect(detailA['creator_id']).toBe(listA['creator_id']);
    expect(detailB['creator_id']).toBe(listB['creator_id']);
    expect(detailA['creator_name']).toBeNull();
  });
});

/**
 * F59: a pending competitive result with an erased team member. Erasure invents no approval and voids nothing; the
 * remaining players' reviews still confirm it and the projection replays the withdrawn member from retained inputs.
 */
describe.skipIf(!environment.env)(
  'Erasure: pending competitive result',
  { timeout: 300_000 },
  () => {
    let kit: RankedResultKit;
    beforeAll(async () => {
      kit = await createRankedResultFixtures(environment.env!);
    });

    it('F59: the other members still confirm; ledger, ratings and replay stay consistent', async () => {
      const eventId = await kit.event(await kit.league());
      const submitted = await kit.submit(eventId, playedAt(120).played, { groupNumber: 2 });
      if (submitted.error) throw new Error('submit failed: ' + JSON.stringify(submitted.error));
      const proposalId = String(asRecord(submitted.data)['proposal_id']);
      const subject = kit.players[5]!.id;
      const reviewers = [kit.players[4]!, kit.players[6]!];
      const peers = [kit.players[4]!.id, kit.players[6]!.id, kit.players[7]!.id];

      const result = await eraseAccount(subject);
      expect(result['tombstone_created']).toBe(true);
      expect(await tablesMentioning(subject)).toEqual([]);
      // The proposal is untouched: still pending, nothing approved on anyone's behalf.
      expect(
        await scalar(
          'select status from public.match_event_result_proposals where id = ' + L(proposalId)
        )
      ).toBe('pending');
      expect(
        await count(
          'select count(*)::int from public.match_event_result_reviews where proposal_id = ' +
            L(proposalId)
        )
      ).toBe(0);
      const tombstone = String(
        await scalar(
          "select i.id::text from public.participant_identities i where i.state = 'withdrawn' and strpos((select teams::text from public.match_event_result_proposal_versions where proposal_id = " +
            L(proposalId) +
            ' and version = 1), i.id::text) > 0'
        )
      );
      // Retained anonymized input: the initialization, never a live rating row.
      expect(
        await count(
          'select count(*)::int from public.player_rating_initializations where user_id = ' +
            L(tombstone)
        )
      ).toBe(1);

      for (const reviewer of reviewers) {
        const approved = await kit.approve(proposalId, 1, reviewer);
        if (approved.error) throw new Error('approve failed: ' + JSON.stringify(approved.error));
      }
      expect(
        await scalar(
          'select status from public.match_event_result_proposals where id = ' + L(proposalId)
        )
      ).toBe('confirmed');
      expect(
        await count(
          'select count(*)::int from public.player_rating_events where game_group_id = ' +
            L(proposalId)
        )
      ).toBe(4);
      expect(
        await count(
          'select count(*)::int from public.player_rating_events where game_group_id = ' +
            L(proposalId) +
            ' and user_id = ' +
            L(tombstone)
        )
      ).toBe(1);
      expect(
        await count(
          'select count(*)::int from public.global_player_ratings where user_id = ' + L(tombstone)
        )
      ).toBe(0);
      // Survivors got their rating update; a replay of the whole stream still works.
      const rows = await sqlRows(
        'select confirmed_competitive_game_groups g from public.global_player_ratings where user_id in (' +
          peers.map((id) => L(id)).join(',') +
          ')'
      );
      expect(rows.map((row) => Number(row['g']))).toEqual([1, 1, 1]);
      await expect(
        fixtureSql(
          'do $probe$ declare v_revision bigint; v_replay record; begin ' +
            'select c.committed_revision + 1 into v_revision from public.player_rating_projection_control c where c.singleton; ' +
            'select * into v_replay from public.rating_projection_replay(v_revision); ' +
            "raise exception 'PROBE:ok'; end $probe$;"
        )
      ).rejects.toThrow(/PROBE:ok/);
    });
  }
);

/** Same erased-team-member scenario, confirmed by the 48h deadline sweep instead of manual approvals. */
describe.skipIf(!environment.env)(
  'Erasure: pending competitive result at its deadline',
  { timeout: 300_000 },
  () => {
    let kit: RankedResultKit;
    beforeAll(async () => {
      kit = await createRankedResultFixtures(environment.env!);
    });

    it('F59: the 48h deadline sweep confirms the pending result with the withdrawn member', async () => {
      const eventId = await kit.event(await kit.league());
      const submitted = await kit.submit(eventId, playedAt(120).played, { groupNumber: 1 });
      if (submitted.error) throw new Error('submit failed: ' + JSON.stringify(submitted.error));
      const proposalId = String(asRecord(submitted.data)['proposal_id']);
      const subject = kit.players[1]!.id;
      const peers = [kit.players[0]!.id, kit.players[2]!.id, kit.players[3]!.id];
      await eraseAccount(subject);
      expect(await tablesMentioning(subject)).toEqual([]);
      const tombstone = String(
        await scalar(
          "select i.id::text from public.participant_identities i where i.state = 'withdrawn' and strpos((select teams::text from public.match_event_result_proposal_versions where proposal_id = " +
            L(proposalId) +
            ' and version = 1), i.id::text) > 0'
        )
      );
      await setResultReviewDeadlineOffset(proposalId, 1, -60);
      expect(await processDueMatchEventResults()).toMatchObject({ confirmed: 1 });
      expect(
        await scalar(
          'select status from public.match_event_result_proposals where id = ' + L(proposalId)
        )
      ).toBe('confirmed');
      expect(
        await count(
          'select count(*)::int from public.player_rating_events where game_group_id = ' +
            L(proposalId)
        )
      ).toBe(4);
      expect(
        await count(
          'select count(*)::int from public.player_rating_events where game_group_id = ' +
            L(proposalId) +
            ' and user_id = ' +
            L(tombstone)
        )
      ).toBe(1);
      expect(
        await count(
          'select count(*)::int from public.global_player_ratings where user_id = ' + L(tombstone)
        )
      ).toBe(0);
      const rows = await sqlRows(
        'select confirmed_competitive_game_groups g from public.global_player_ratings where user_id in (' +
          peers.map((id) => L(id)).join(',') +
          ')'
      );
      expect(rows.map((row) => Number(row['g']))).toEqual([1, 1, 1]);
      await expect(
        fixtureSql(
          'do $probe$ declare v_revision bigint; v_replay record; begin ' +
            'select c.committed_revision + 1 into v_revision from public.player_rating_projection_control c where c.singleton; ' +
            'select * into v_replay from public.rating_projection_replay(v_revision); ' +
            "raise exception 'PROBE:ok'; end $probe$;"
        )
      ).rejects.toThrow(/PROBE:ok/);
    });
  }
);
