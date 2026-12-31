import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { sqlText } from './helpers/provisional-player-fixtures';
import { createRankedResultFixtures, type RankedResultKit } from './helpers/ranked-result-fixtures';
import { localDatabaseUrl } from './helpers/sql-transport';
import {
  insertBulkConfirmedGroups,
  rebuildCommunityStatistics,
  type BulkConfirmedGroup
} from './helpers/statistics-bulk-history-fixtures';

const environment = localSupabaseEnv();
const OPTIONS = { timeoutMs: 120_000 };

/** The single-pass aggregate is checked against the implementation it replaced, taken verbatim. */
function referenceFunction() {
  const source = readFileSync(
    'supabase/migrations/20261102101000_statistics_projection.sql',
    'utf8'
  );
  const found = /create function public\.statistics_apply_summaries[\s\S]*?\nend \$\$;/.exec(
    source
  );
  if (!found) throw new Error('Reference statistics_apply_summaries not found');
  return found[0]
    .replace('public.statistics_apply_summaries', 'pg_temp.reference_apply_summaries')
    .replaceAll('statistics_expected_', 'reference_expected_');
}

/** Stable pseudo-random number in [0, n) per group and purpose. */
const pick = (column: string, salt: string, n: number) =>
  `(abs(hashtext(${column}::text || '${salt}')::bigint) % ${n})::int`;

/** One of `values` per group, chosen by `pick`. */
const choose = (column: string, salt: string, values: string[]) =>
  `case ${pick(column, salt, values.length)} ${values.map((value, i) => `when ${i} then ${value}`).join(' ')} end`;

/**
 * Widens the seeded facts, which the aggregate alone reads: every classification and set shape, two
 * Leagues, tied and missing rating values, tied play instants and players active in two communities.
 */
function vary(communities: [string, string]) {
  const g = 'f.game_group_id';
  const side = (salt: string) => choose(g, salt, ["'team_a'", "'team_b'", 'null']);
  const mine = `f.community_id = any (array[${communities.map((id) => sqlText(id) + '::uuid').join(',')}])`;
  const statements = [
    `update public.statistics_group_facts f set
       community_id = case when ${pick(g, 'c', 4)} = 0 then ${sqlText(communities[1])}::uuid else f.community_id end,
       classification = ${choose(g, 'k', ["'team_a'", "'team_b'", "'draw'", "'incomplete'"])},
       league_eligible = false,
       sets_a = ${pick(g, 'sa', 3)}, sets_b = ${pick(g, 'sb', 3)},
       games_a = ${pick(g, 'ga', 8)}, games_b = ${pick(g, 'gb', 8)},
       straight_winner = ${side('s')}, deciding_winner = ${side('d')}, first_set_winner = ${side('f')},
       three_set = ${pick(g, 't', 2)} = 0, incomplete_decider = ${pick(g, 'i', 3)} = 0,
       played_at = date_trunc('day', f.played_at, 'UTC') - make_interval(days => ${pick(g, 'day', 9)})
         + make_interval(hours => ${pick(g, 'h', 2)}),
       played_day = (f.played_at at time zone 'UTC')::date - ${pick(g, 'day', 9)}
     where ${mine}`,
    `update public.statistics_group_facts f set
       league_id = md5('league' || ${pick(g, 'l', 2)})::uuid,
       league_eligible = true
     where ${mine} and f.match_type = 'competitive' and f.classification <> 'incomplete'
       and ${pick(g, 'e', 3)} > 0`,
    ...['participant', 'pair', 'opponent'].map(
      (table) =>
        `update public.statistics_${table}_facts t set community_id = f.community_id
           from public.statistics_group_facts f where t.game_group_id = f.game_group_id and ${mine}`
    ),
    `update public.statistics_participant_facts f set
       rating_calc_revision = 1,
       rating_delta = (${pick('(f.game_group_id, f.user_id)', 'r', 7)} - 3) * 0.05,
       expected_score = ${pick('(f.game_group_id, f.user_id)', 'x', 9)} * 0.1,
       opponent_team_strength = case when ${pick(g, 'o', 3)} > 0 then ${pick(g, 'v', 5)} * 0.5 end
     where ${mine} and ${pick(g, 'rated', 3)} > 0`,
    `update public.statistics_pair_facts f set
       rating_calc_revision = 1, expected_score = ${pick('(f.game_group_id, f.side)', 'px', 9)} * 0.1,
       opponent_team_strength = ${pick('(f.game_group_id, f.side)', 'po', 5)} * 0.5
     where ${mine} and ${pick(g, 'rated', 3)} > 0`,
    `update public.statistics_opponent_facts f set
       low_rating_delta = (${pick('(f.game_group_id, f.player_low)', 'ol', 5)} - 2) * 0.1,
       high_rating_delta = (${pick('(f.game_group_id, f.player_high)', 'oh', 5)} - 2) * 0.1,
       low_expected_score = 0.3, high_expected_score = 0.7,
       low_opponent_strength = 2.5, high_opponent_strength = 3.5
     where ${mine} and ${pick(g, 'rated', 3)} > 0`
  ];
  return statements;
}

const PUBLISHED = `select 'summary' as source, to_jsonb(s) - 'updated_at' as row
    from public.statistics_scope_summaries s
  union all select 'day', to_jsonb(d) - 'updated_at' from public.statistics_daily_buckets d
  order by 1, 2`;

const CLEAR =
  'delete from public.statistics_scope_summaries; delete from public.statistics_daily_buckets';

describe.skipIf(!environment.env)('statistics summary aggregate', () => {
  it('publishes the same values as the replaced implementation, without per-fact calls', async () => {
    const kits: RankedResultKit[] = [];
    // Superuser: function call tracking needs it. Everything below the seed is rolled back.
    const url = new URL(await localDatabaseUrl());
    url.username = 'supabase_admin';
    const client = new Client({ connectionString: url.toString() });
    try {
      for (let i = 0; i < 2; i += 1) kits.push(await createRankedResultFixtures(environment.env!));
      const midnight = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
      for (const [lane, kit] of kits.entries()) {
        // The second shape swaps partners; the first and third players stay opponents, as approval needs.
        const player = (seat: number) => kit.players[seat]!.id;
        for (const [shape, teams] of [
          kit.teamsOf(1),
          { team_a: [player(0), player(3)], team_b: [player(1), player(2)] } satisfies ReturnType<
            RankedResultKit['teamsOf']
          >
        ].entries()) {
          const groups: BulkConfirmedGroup[] = [];
          for (let i = 0; i < 15; i += 1)
            groups.push({
              eventType: i % 3 === 0 ? 'friendly' : 'competitive',
              playedAtIso: new Date(midnight - (i + 1) * 43_200_000 - (lane * 100 + shape) * 1000)
                .toISOString()
                .replace('.000Z', 'Z')
            });
          await insertBulkConfirmedGroups({ ...kit, teamsOf: () => teams }, groups, OPTIONS);
        }
        await rebuildCommunityStatistics(kit.communityId, OPTIONS);
      }

      await client.connect();
      const run = async (sql: string) => (await client.query(sql)).rows;
      const published = () => run(PUBLISHED);
      const apply = async (name: string, args = 'null, null') =>
        Number((await run(`select ${name}(${args}) as changed`))[0].changed);
      const current = 'public.statistics_apply_summaries';
      const reference = 'pg_temp.reference_apply_summaries';

      await run('begin');
      await run(referenceFunction());
      const communities: [string, string] = [kits[0]!.communityId, kits[1]!.communityId];
      for (const statement of vary(communities)) await run(statement);

      // Full rebuild from empty, and the call-count guard of the current implementation.
      await run(CLEAR);
      await run("set local track_functions = 'all'");
      const changed = await apply(current);
      const calls = Object.fromEntries(
        (await run('select funcname, calls::int from pg_stat_xact_user_functions')).map((row) => [
          row.funcname,
          row.calls
        ])
      );
      await run("set local track_functions = 'none'");
      const full = await published();
      expect(full.length).toBeGreaterThan(500);
      expect(changed).toBe(full.length);
      // Ordered reductions run once per published row; nothing runs per fact row.
      for (const perFact of ['statistics_json_add', 'statistics_cand', 'statistics_utc_text'])
        expect(calls[perFact]).toBeUndefined();
      expect(calls['statistics_seq_from']).toBeLessThanOrEqual(full.length);
      expect(calls['statistics_recent']).toBeLessThanOrEqual(full.length);

      await run(CLEAR);
      expect(await apply(reference)).toBe(changed);
      expect(full).toEqual(await published());

      // Unchanged facts rewrite nothing.
      expect(await apply(current)).toBe(0);

      // Incremental: one group changes outcome and leaves its League and community.
      const [group] = await run(
        `select game_group_id as id, community_id as community,
                (team_a_players || team_b_players) as players
           from public.statistics_group_facts
          where community_id = ${sqlText(communities[0])}::uuid and league_eligible
          order by game_group_id limit 1`
      );
      const id = sqlText(group.id) + '::uuid';
      const moved = `community_id = ${sqlText(communities[1])}::uuid`;
      await run(
        `update public.statistics_group_facts set ${moved}, classification = 'draw',
           league_eligible = false, league_id = null where game_group_id = ${id}`
      );
      for (const table of ['participant', 'pair', 'opponent'])
        await run(
          `update public.statistics_${table}_facts set ${moved}, league_eligible = false,
             league_id = null where game_group_id = ${id}`
        );
      const array = (ids: string[]) => 'array[' + ids.map(sqlText).join(',') + ']::uuid[]';
      const affected = array(group.players) + ', ' + array(communities);

      await run('savepoint incremental');
      const referenceChanged = await apply(reference, affected);
      const referenceRows = await published();
      await run('rollback to savepoint incremental');
      expect(await apply(current, affected)).toBe(referenceChanged);
      const incremental = await published();
      expect(referenceChanged).toBeGreaterThan(0);
      expect(incremental).toEqual(referenceRows);

      // Incremental equals a full rebuild of the same facts.
      await run(CLEAR);
      await apply(current);
      expect(await published()).toEqual(incremental);
    } finally {
      await client.query('rollback').catch(() => undefined);
      await client.end().catch(() => undefined);
      for (const kit of kits.reverse()) await kit.cleanup();
    }
  }, 300_000);
});
