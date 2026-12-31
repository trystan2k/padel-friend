import { mkdirSync, writeFileSync } from 'node:fs';
import { Client } from 'pg';
import { expect, it } from 'vitest';
import { localSupabaseEnv } from '../test/helpers/local-supabase-env';
import { sqlRows } from '../test/helpers/match-registration-sql';
import { sqlText } from '../test/helpers/provisional-player-fixtures';
import {
  createRankedResultFixtures,
  playedAt,
  type RankedResultKit
} from '../test/helpers/ranked-result-fixtures';
import { localDatabaseUrl, queryTrustedSql } from '../test/helpers/sql-transport';
import {
  insertBulkConfirmedGroups,
  rebuildCommunityStatistics,
  type BulkConfirmedGroup
} from '../test/helpers/statistics-bulk-history-fixtures';

// Approval latency through the real API (authenticated role, 8 s limit) and nested plans of one
// approval and of the two match readers, at two history sizes. Fixtures are removed afterwards.

const VOLUMES = (process.env.MEASURE_VOLUMES ?? '150,1000').split(',').map(Number);
const APPROVALS = Number(process.env.MEASURE_APPROVALS ?? 20);
const KITS = 4;
// `MEASURE_COMMUNITIES=1` puts the whole history in the approving community. `MEASURE_QUARTETS`
// then says who played it: 4 quartets (the approving players have a quarter), or 1 (all of it).
const ONE_COMMUNITY = process.env.MEASURE_COMMUNITIES === '1';
const QUARTETS = Number(process.env.MEASURE_QUARTETS ?? KITS);
const SUFFIX = ONE_COMMUNITY ? `-one-community-${QUARTETS}q` : '';
const SLOW = { timeoutMs: 900_000 };
const OUTPUT = 'test-results/measure';

const environment = localSupabaseEnv();

/** History group `i`: 1 to 14 days ago, ahead of nothing measured. */
function history(i: number): BulkConfirmedGroup {
  const midnight = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const noon = midnight - ((i % 14) + 1) * 86_400_000 + 12 * 3_600_000 + i * 1_000;
  return {
    eventType: Math.floor(i / KITS) % 2 === 0 ? 'competitive' : 'friendly',
    playedAtIso: new Date(noon).toISOString().replace('.000Z', 'Z')
  };
}

/** Each pending result is played after every earlier one, so its approval needs no replay. */
let secondsAgo = 20_000;

/** A pending Competitive result, waiting for the other team. */
async function pending(kit: RankedResultKit) {
  secondsAgo -= 60;
  const eventId = await kit.event(null, 'competitive');
  await kit.submit(eventId, playedAt(secondsAgo).played);
  return { eventId, proposalId: await kit.proposalId(eventId) };
}

async function timed(run: () => PromiseLike<unknown>) {
  const from = performance.now();
  await run();
  return Math.round(performance.now() - from);
}

function percentile(values: number[], share: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)]!;
}

type Plan = { 'Query Text': string; Plan: Record<string, unknown> };

/**
 * Runs `statement` as `userId` in a rolled-back transaction and returns every nested statement
 * (auto_explain) and every function's own time (track_functions). Needs the local superuser.
 */
async function profile(userId: string, statement: string) {
  const url = new URL(await localDatabaseUrl());
  url.username = 'supabase_admin';
  const client = new Client({ connectionString: url.toString() });
  const nested: { ms: number; plan: Plan }[] = [];
  client.on('notice', (notice) => {
    const found = /duration: ([\d.]+) ms\s+plan:\s*(\{[\s\S]*\})/.exec(notice.message ?? '');
    if (!found) return;
    const plan: Plan = JSON.parse(found[2]!);
    nested.push({ ms: Number(found[1]), plan });
  });
  await client.connect();
  try {
    await client.query('begin');
    for (const setting of [
      'auto_explain.log_min_duration = 0',
      'auto_explain.log_nested_statements = on',
      'auto_explain.log_analyze = on',
      'auto_explain.log_buffers = on',
      'auto_explain.log_triggers = on',
      "auto_explain.log_format = 'json'",
      "auto_explain.log_level = 'notice'",
      "track_functions = 'all'",
      'client_min_messages = notice'
    ])
      await client.query('set local ' + setting);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: 'authenticated' })
    ]);
    await client.query('set local role authenticated');
    const from = performance.now();
    await client.query(statement);
    // Deferred constraint triggers run at commit: run them before rolling back.
    await client.query('set constraints all immediate');
    const totalMs = Math.round(performance.now() - from);
    await client.query('reset role');
    const functions = await client.query(
      'select funcname as name, calls::int, round(total_time::numeric, 1)::float as total_ms, round(self_time::numeric, 1)::float as self_ms from pg_stat_xact_user_functions order by self_time desc limit 25'
    );
    return { totalMs, functions: functions.rows, nested };
  } finally {
    await client.query('rollback');
    await client.end();
  }
}

/** Nested statements grouped by text, slowest first (times include what each statement calls). */
function statements(nested: { ms: number; plan: Plan }[]) {
  const byText = new Map<string, { calls: number; ms: number; buffers: number }>();
  for (const { ms, plan } of nested) {
    const text = plan['Query Text'].replaceAll(/\s+/g, ' ').trim().slice(0, 160);
    const entry = byText.get(text) ?? { calls: 0, ms: 0, buffers: 0 };
    entry.calls += 1;
    entry.ms += ms;
    entry.buffers +=
      Number(plan.Plan['Shared Hit Blocks'] ?? 0) + Number(plan.Plan['Shared Read Blocks'] ?? 0);
    byText.set(text, entry);
  }
  return [...byText]
    .map(([text, entry]) => ({ ...entry, ms: Math.round(entry.ms * 10) / 10, text }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 25);
}

it.skipIf(!environment.env)(
  'approval latency and query plans',
  async () => {
    mkdirSync(OUTPUT, { recursive: true });
    const kits: RankedResultKit[] = [];
    try {
      for (let i = 0; i < KITS; i += 1)
        kits.push(await createRankedResultFixtures(environment.env!));
      const focal = kits[0]!;
      let seeded = 0;
      for (const volume of VOLUMES) {
        for (const [lane, kit] of kits.entries()) {
          const groups: BulkConfirmedGroup[] = [];
          for (let i = seeded + lane; i < volume; i += KITS) groups.push(history(i));
          const players = kits[lane % QUARTETS]!;
          const target = ONE_COMMUNITY
            ? { ...players, communityId: focal.communityId, creator: focal.creator }
            : kit;
          await insertBulkConfirmedGroups(target, groups, SLOW);
        }
        seeded = volume;
        // Bulk rows have no rating ledger: the first approval replays the stream and ledgers them.
        const warmUp = await pending(focal);
        await queryTrustedSql(
          "do $paf$ begin perform set_config('request.jwt.claims', " +
            sqlText(JSON.stringify({ sub: focal.players[2]!.id, role: 'authenticated' })) +
            ', true); perform public.review_match_event_result(' +
            sqlText(warmUp.proposalId) +
            "::uuid, 1, 'approve', null, null, gen_random_uuid()); end $paf$",
          SLOW
        );
        for (const kit of kits) await rebuildCommunityStatistics(kit.communityId, SLOW);
        await queryTrustedSql('analyze', SLOW);

        const target = await pending(focal);
        const approval = await profile(
          focal.players[2]!.id,
          `select public.review_match_event_result(${sqlText(target.proposalId)}::uuid, 1, 'approve', null, null, gen_random_uuid())`
        );
        const readers: Record<string, unknown> = {};
        for (const reader of ['get_match_event', 'get_match_event_result_proposals']) {
          const read = await profile(
            focal.players[0]!.id,
            `select public.${reader}(${sqlText(warmUp.eventId)}::uuid)`
          );
          readers[reader] = {
            totalMs: read.totalMs,
            functions: read.functions,
            statements: statements(read.nested)
          };
        }

        // Tail approvals: each result is played after the previous one, as a normal evening.
        const times: number[] = [];
        const failures: string[] = [];
        for (let i = 0; i < APPROVALS; i += 1) {
          const next = await pending(focal);
          try {
            times.push(await timed(() => focal.approve(next.proposalId)));
          } catch (error) {
            failures.push(error instanceof Error ? error.message : String(error));
          }
        }
        const [counted] = await sqlRows(
          'select count(*)::int as groups from public.match_event_result_official_state'
        );
        const report = {
          volume,
          officialGroups: counted?.['groups'],
          approvals: times.length,
          p50: percentile(times, 0.5),
          p95: percentile(times, 0.95),
          max: Math.max(...times),
          times,
          failures,
          profiledApproval: {
            totalMs: approval.totalMs,
            functions: approval.functions,
            statements: statements(approval.nested)
          },
          readers
        };
        writeFileSync(`${OUTPUT}/summary-${volume}${SUFFIX}.json`, JSON.stringify(report, null, 1));
        console.info(`APPROVAL ${volume} p50=${report.p50} p95=${report.p95} max=${report.max}`);
        expect(failures).toEqual([]);
      }
    } finally {
      // The shared community's groups belong to every quartet, so its own kit is removed first.
      for (const kit of ONE_COMMUNITY ? kits : kits.reverse()) await kit.cleanup();
    }
  },
  3_600_000
);
