import { beforeEach, describe, expect, it } from 'vitest';
import { eraseAccount, tablesMentioning } from './helpers/account-erasure-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { asRecord } from './helpers/match-registration-sql';
import {
  createRankedResultFixtures,
  playedAt,
  type RankedResultKit
} from './helpers/ranked-result-fixtures';

const environment = localSupabaseEnv();
const correctedSets = [
  { position: 1, team_a_games: 6, team_b_games: 3, completed: true },
  { position: 2, team_a_games: 6, team_b_games: 2, completed: true }
];

/**
 * F63: the readers return scope-local `former-…` refs for erased players. A score-only correction or amendment
 * candidate sends them back unchanged and the command resolves them against THIS proposal's retained participants.
 */
describe.skipIf(!environment.env)(
  'Erasure: result corrections with an erased player',
  { timeout: 300_000 },
  () => {
    let kit: RankedResultKit;
    const creator = () => kit.players[0]!;

    // Erasing a player leaves the kit's registered roster unusable for new events: one kit per test.
    beforeEach(async () => {
      kit = await createRankedResultFixtures(environment.env!);
    });

    const readTeams = async (eventId: string, proposalId: string) => {
      const read = await kit.rpc(creator(), 'get_match_event_result_proposals', {
        p_match_event_id: eventId
      });
      if (read.error) throw new Error('reader failed: ' + read.error.message);
      const rows = Array.isArray(read.data) ? read.data.map((row) => asRecord(row)) : [];
      const proposal = rows.find((row) => row['proposal_id'] === proposalId);
      if (!proposal) throw new Error('proposal not found');
      const teams = asRecord(proposal['teams']);
      const side = (key: string) =>
        (Array.isArray(teams[key]) ? teams[key] : []).map((entry) =>
          String(asRecord(entry)['user_id'])
        );
      return {
        team_a: side('team_a'),
        team_b: side('team_b'),
        version: Number(proposal['version'])
      };
    };

    it('score correction of a pending result keeps the former ref and succeeds; invented/foreign refs are rejected', async () => {
      const eventId = await kit.event(await kit.league());
      const submitted = await kit.submit(eventId, playedAt(120).played, { groupNumber: 2 });
      if (submitted.error) throw new Error('submit failed: ' + JSON.stringify(submitted.error));
      const proposalId = String(asRecord(submitted.data)['proposal_id']);
      const otherEvent = await kit.event(await kit.league());
      const other = await kit.submit(otherEvent, playedAt(120).played, { groupNumber: 1 });
      if (other.error) throw new Error('submit failed: ' + JSON.stringify(other.error));
      const otherProposal = String(asRecord(other.data)['proposal_id']);
      await eraseAccount(kit.players[5]!.id);
      const { version, ...teams } = await readTeams(eventId, proposalId);
      const former = [...teams.team_a, ...teams.team_b].filter((ref) => ref.startsWith('former-'));
      expect(former).toHaveLength(1);

      const correct = (
        p_teams: unknown,
        p_proposal_id = proposalId,
        p_expected_version = version
      ) =>
        kit.rpc(creator(), 'correct_match_event_result', {
          p_proposal_id,
          p_expected_version,
          p_teams,
          p_sets: correctedSets,
          p_played_local: playedAt(120).played,
          p_court_label: 'Court 1',
          p_request_id: crypto.randomUUID()
        });

      const invented = {
        team_a: teams.team_a.map((ref) =>
          ref.startsWith('former-') ? 'former-0123456789abcdef' : ref
        ),
        team_b: teams.team_b.map((ref) =>
          ref.startsWith('former-') ? 'former-0123456789abcdef' : ref
        )
      };
      expect((await correct(invented)).error).not.toBeNull();
      // A live player written as a former ref is not a retained withdrawn participant either.
      expect(
        (
          await correct({
            team_a: ['former-' + 'a'.repeat(16), teams.team_a[1]],
            team_b: teams.team_b
          })
        ).error
      ).not.toBeNull();

      const ok = await correct(teams);
      expect(ok.error).toBeNull();
      expect(asRecord(ok.data)['version']).toBe(version + 1);
      expect(await tablesMentioning(kit.players[5]!.id)).toEqual([]);
      const after = await readTeams(eventId, proposalId);
      expect(after.team_a).toEqual(teams.team_a);
      expect(after.team_b).toEqual(teams.team_b);
      expect(after.version).toBe(version + 1);

      // The same refs are scoped to this proposal: another result's command rejects them.
      expect((await correct(teams, otherProposal, 1)).error).not.toBeNull();
    });

    it('an amendment candidate of a confirmed result keeps the former ref and succeeds', async () => {
      const eventId = await kit.event(await kit.league());
      const submitted = await kit.submit(eventId, playedAt(120).played, { groupNumber: 1 });
      if (submitted.error) throw new Error('submit failed: ' + JSON.stringify(submitted.error));
      const proposalId = String(asRecord(submitted.data)['proposal_id']);
      const approval = await kit.approve(proposalId, 1, kit.players[2]);
      const confirmationId = String(asRecord(approval.data)['confirmation_id']);
      expect(approval.error).toBeNull();
      const requested = await kit.rpc(kit.players[2]!, 'request_result_amendment', {
        p_proposal_id: proposalId,
        p_expected_confirmation_id: confirmationId,
        p_reason: 'Score was entered wrongly',
        p_command_id: crypto.randomUUID()
      });
      expect(requested.error).toBeNull();
      const amendmentId = String(asRecord(requested.data)['amendment_id']);
      await eraseAccount(kit.players[3]!.id);
      const teams = await readTeams(eventId, proposalId);
      expect(
        [...teams.team_a, ...teams.team_b].filter((ref) => ref.startsWith('former-'))
      ).toHaveLength(1);

      const candidate = await kit.rpc(creator(), 'submit_result_amendment_candidate', {
        p_amendment_id: amendmentId,
        p_expected_base_confirmation_id: confirmationId,
        p_teams: { team_a: teams.team_a, team_b: teams.team_b },
        p_sets: correctedSets,
        p_played_local: playedAt(120).played,
        p_court_label: 'Court 2',
        p_command_id: crypto.randomUUID()
      });
      expect(candidate.error).toBeNull();
      const invented = await kit.rpc(creator(), 'submit_result_amendment_candidate', {
        p_amendment_id: amendmentId,
        p_expected_base_confirmation_id: confirmationId,
        p_expected_candidate_version: 1,
        p_teams: {
          team_a: teams.team_a.map((ref) =>
            ref.startsWith('former-') ? 'former-0123456789abcdef' : ref
          ),
          team_b: teams.team_b.map((ref) =>
            ref.startsWith('former-') ? 'former-0123456789abcdef' : ref
          )
        },
        p_sets: correctedSets,
        p_played_local: playedAt(120).played,
        p_court_label: 'Court 2',
        p_command_id: crypto.randomUUID()
      });
      expect(invented.error).not.toBeNull();
    });
  }
);
