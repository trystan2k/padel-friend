import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  readStatisticsGroupDetail,
  readStatisticsHistory
} from '../src/features/statistics/statistics-history.server';
import { decodeHistoryPage } from '../src/features/statistics/statistics-decoders';
import {
  createRankedResultFixtures,
  playedAt,
  type RankedResultKit
} from './helpers/ranked-result-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { eraseAccount } from './helpers/account-erasure-fixtures';
import { asRecord, fixtureSql, sqlRows } from './helpers/match-registration-sql';
import { sqlText } from './helpers/provisional-player-fixtures';
import { validateStatisticsHistoryInput } from '../src/features/statistics/statistics.validators';

const environment = localSupabaseEnv();
/** The fields of one history item before PAF-287. */
const HISTORY_KEYS = [
  'key',
  'kind',
  'event_id',
  'group_number',
  'game_group_id',
  'status',
  'match_type',
  'community_id',
  'community_name',
  'league_id',
  'league_name',
  'venue_name',
  'timezone',
  'sort_at',
  'played_at',
  'viewer_side',
  'opponents',
  'outcome',
  'classification',
  'sets',
  'sets_a',
  'sets_b',
  'games_a',
  'games_b',
  'rating_delta'
];
describe.skipIf(!environment.env)(
  'history reader with database fixtures',
  { timeout: 300_000 },
  () => {
    let kit: RankedResultKit;
    let confirmed: string;
    let fixtureEventId: string;
    beforeAll(async () => {
      kit = await createRankedResultFixtures(environment.env!, { levels: [4, 4, 4, 4] });
      fixtureEventId = await kit.event();
      const result = await kit.submit(fixtureEventId, playedAt(900).played);
      if (result.error) throw result.error;
      confirmed = String(asRecord(result.data)['proposal_id']);
      const approval = await kit.approve(confirmed);
      if (approval.error) throw approval.error;
      const pendingEvent = await kit.event();
      const pending = await kit.submit(pendingEvent, playedAt(800).played);
      if (pending.error) throw pending.error;
    });
    afterAll(async () => {
      if (!kit) return;
      const players = kit.players.map((player) => sqlText(player.id)).join(',');
      await fixtureSql(`delete from public.statistics_scope_summaries where subject_players && array[${players}]::uuid[] or subject_a = ${sqlText(kit.communityId)};
      delete from public.statistics_daily_buckets where subject_players && array[${players}]::uuid[] or subject_a = ${sqlText(kit.communityId)};`);
      await kit.cleanup();
    });
    it('reads member history in merge order and repeats a cursor deterministically', async () => {
      const input = validateStatisticsHistoryInput({ communityId: kit.communityId, limit: 1 });
      const first = await readStatisticsHistory(kit.players[0]!.client, input);
      expect(first.status).toBe('ok');
      if (first.status !== 'ok' || !first.value.next_cursor)
        throw new Error('Expected first page cursor');
      const next = { ...input, cursor: first.value.next_cursor };
      const one = await readStatisticsHistory(kit.players[0]!.client, next);
      const two = await readStatisticsHistory(kit.players[0]!.client, next);
      expect(one).toEqual(two);
      expect(one.status).toBe('ok');
      if (one.status !== 'ok') throw new Error('Expected second page');
      const items = [...first.value.items, ...one.value.items];
      expect(items.map((item) => item.status).sort()).toEqual(['pending', 'played']);
      expect(items.map((item) => item.sort_at)).toEqual(
        items
          .map((item) => item.sort_at)
          .sort()
          .reverse()
      );
    });
    const readItems = async (who: number, args: Record<string, unknown> = {}) => {
      const result = await kit.players[who]!.client.rpc('list_statistics_history', args);
      expect(result.error).toBeNull();
      const items = asRecord(result.data)['items'];
      const raw = (Array.isArray(items) ? items : []).map((item) => asRecord(item));
      return { raw, items: decodeHistoryPage(result.data).items };
    };
    const partnerOf = async (who: number, args: Record<string, unknown> = {}) => {
      const { items } = await readItems(who, { p_include_partner: true, ...args });
      return items.find((item) => item.game_group_id === confirmed)?.partner;
    };
    const named = (player: number) => ({ display_name: `Ranked Player ${player + 1}` });

    it('returns the partner to each of the four players, only on request', async () => {
      // Teams: players 0 and 1 against players 2 and 3.
      for (const [player, partner] of [
        [0, 1],
        [1, 0],
        [2, 3],
        [3, 2]
      ] as const) {
        expect(await partnerOf(player)).toEqual(named(partner));
        const { items } = await readItems(player, { p_include_partner: true });
        const pending = items.find((item) => item.status === 'pending');
        expect(pending).toHaveProperty('partner', null);
      }
      const before = await readItems(0);
      for (const item of before.raw)
        expect(Object.keys(item).sort()).toEqual([...HISTORY_KEYS].sort());
      const withPartner = await readItems(0, { p_include_partner: true });
      for (const item of withPartner.raw)
        expect(Object.keys(item).sort()).toEqual([...HISTORY_KEYS, 'partner'].sort());
      const server = await readStatisticsHistory(
        kit.players[0]!.client,
        validateStatisticsHistoryInput({ includePartner: true })
      );
      expect(JSON.stringify(server)).toContain('"partner":{"display_name":"Ranked Player 2"}');
    });

    it("reads another player's partner under the access rules of opponents", async () => {
      const subject = {
        p_community_id: kit.communityId,
        p_subject_player_id: kit.players[2]!.id
      };
      expect(await partnerOf(0, subject)).toEqual(named(3));
      const outsider = await kit.actor();
      const denied = await outsider.client.rpc('list_statistics_history', {
        ...subject,
        p_include_partner: true
      });
      expect(denied.error?.message).toContain('STATISTICS_NOT_FOUND');
    });

    it('keeps the grants and one version of the reader', async () => {
      const rows = await sqlRows(
        `select has_function_privilege('anon', oid, 'execute') as anon,
           has_function_privilege('authenticated', oid, 'execute') as authenticated,
           has_function_privilege('service_role', oid, 'execute') as service
         from pg_catalog.pg_proc where proname = 'list_statistics_history'`
      );
      expect(rows).toEqual([{ anon: false, authenticated: true, service: false }]);
    });

    it('returns a deleted partner without a name or id', async () => {
      const partner = kit.players[1]!.id;
      await eraseAccount(partner);
      expect(await partnerOf(0)).toEqual({ display_name: null });
      const { raw } = await readItems(0, { p_include_partner: true });
      expect(JSON.stringify(raw)).not.toContain(partner);
    });

    it('denies outsider confirmed detail without exposing the group', async () => {
      const outsider = await kit.actor();
      expect(
        await readStatisticsGroupDetail(outsider.client, {
          eventId: fixtureEventId,
          groupId: confirmed
        })
      ).toEqual({ status: 'error', code: 'STATISTICS_NOT_FOUND' });
    });
  }
);
