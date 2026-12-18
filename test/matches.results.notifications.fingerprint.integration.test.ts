import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { expectNotificationPushJobs } from './helpers/notification-channel-evidence';
import { ratingEvidenceCleanupSql } from './helpers/fixture-cleanup';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { asRecord, fixtureSql, sqlRows } from './helpers/match-registration-sql';
import { createMatchResultReviewFixtures } from './helpers/match-result-review-fixtures';

const environment = localSupabaseEnv();

// Heavy (nightly) file: inserts ~5,000 auth users, so it stays out of the per-PR integration run.
// The roster-change reactivation path is also proven in matches.results.notifications ("pre-filters an
// ineligible backlog before claims and reactivates changed rosters"); this file adds the scale benchmark.
describe.skipIf(!environment.env)(
  'result alert roster fingerprint at scale',
  { timeout: 300000 },
  () => {
    let f: Awaited<ReturnType<typeof createMatchResultReviewFixtures>>;
    let restoreAlertSchedule: (() => Promise<void>) | null = null;
    const syntheticAuthPrefixes: string[] = [];

    beforeAll(async () => {
      if (!environment.env) throw new Error(environment.reason);
      f = await createMatchResultReviewFixtures(environment.env);
      const [job] = await sqlRows(`select jobid::integer as jobid, active, schedule, command
      from cron.job where jobname = 'padel-friend-match-result-auto-confirm'`);
      if (job?.['active'] === true) {
        await fixtureSql(`select cron.unschedule(${Number(job['jobid'])})`);
        const schedule = String(job['schedule']).replaceAll("'", "''");
        const command = String(job['command']).replaceAll("'", "''");
        restoreAlertSchedule = async () => {
          await fixtureSql(`select cron.schedule(
          'padel-friend-match-result-auto-confirm', '${schedule}', '${command}'
        )`);
          restoreAlertSchedule = null;
        };
      }
    });

    beforeEach(async () => {
      // Producers scan global queues: deactivate inherited candidates so only this case's rows count.
      await fixtureSql(`update public.match_result_alert_deadline_queue
        set active = false, next_attempt_at = null where active;
      update public.match_result_alert_entry_ready_queue
        set active = false, next_attempt_at = null where active;
      update public.match_result_alert_scan_state
        set resume_effective_key = null, resume_candidate_id = null,
            resume_candidate_version = 0, updated_at = pg_catalog.clock_timestamp()`);
    });

    afterEach(async () => {
      await fixtureSql('delete from public.match_result_alert_test_clock');
    });

    afterAll(async () => {
      try {
        if (f) await f.cleanup();
        for (const prefix of syntheticAuthPrefixes)
          await fixtureSql(`${ratingEvidenceCleanupSql(`select id from auth.users where email like '${prefix}-%@test.local'`)}
          delete from auth.users where email like '${prefix}-%@test.local'`);
      } finally {
        try {
          await fixtureSql(`update public.match_result_alert_scan_state
          set resume_effective_key = null, resume_candidate_id = null,
              resume_candidate_version = 0, updated_at = pg_catalog.clock_timestamp()`);
        } finally {
          if (restoreAlertSchedule) await restoreAlertSchedule();
        }
      }
    }, 300_000);

    async function resultAlerts(eventId: string) {
      const alerts = await sqlRows(`
      select n.id::text as id, n.recipient_user_id::text as recipient_user_id,
             n.event_key, n.kind, n.category, n.target_type,
             n.target_id::text as target_id, n.community_id::text as community_id
        from public.notifications n
       where n.category = 'results' and n.target_id = '${eventId}'
       order by n.event_key, n.recipient_user_id
    `);
      await expectNotificationPushJobs(alerts);
      return alerts;
    }

    async function finishedFourPlayerEntryEvent(startsOffsetHours: number) {
      const event = await f.event({ accepted: f.players.slice(1, 4) });
      await fixtureSql(`do $$ declare v_start timestamptz := pg_catalog.clock_timestamp() - interval '${startsOffsetHours} hours';
      begin
        alter table public.match_events disable trigger match_event_immutable;
        update public.match_events set starts_at = v_start, duration_minutes = 60,
          registration_cutoff_at = v_start - interval '1 hour' where id = '${event.id}';
        alter table public.match_events enable trigger match_event_immutable;
      end $$;`);
      return event.id;
    }

    it('benchmarks bounded roster fingerprinting against a 5,000-row ledger', async () => {
      const eventId = await finishedFourPlayerEntryEvent(40_800_000);
      const suffix = crypto.randomUUID().replaceAll('-', '');
      const emailPrefix = `paf8-h3-${suffix}`;
      const ledgerTable = `paf8_registration_ledger_${suffix}`;
      syntheticAuthPrefixes.push(emailPrefix);

      await fixtureSql(`begin;
      insert into auth.users(
        id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at
      )
      select gen_random_uuid(), 'authenticated', 'authenticated',
             '${emailPrefix}-' || ordinal::text || '@test.local', '',
             pg_catalog.clock_timestamp(), '{}'::jsonb, '{}'::jsonb,
             pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp()
         from generate_series(1, 4996) ordinal;

      create temporary table ${ledgerTable} on commit drop as
      select id as user_id, gen_random_uuid() as registration_id,
             gen_random_uuid() as attempt_id
        from auth.users
       where email like '${emailPrefix}-%@test.local';

      insert into public.match_event_registrations(
        id, match_event_id, user_id, lifecycle, participation_status,
        registration_source, requested_at, accepted_at, accepted_order
      )
      select ledger.registration_id, '${eventId}', ledger.user_id, 'expired', null,
             'member', pg_catalog.clock_timestamp(), null, null
        from ${ledgerTable} ledger;

      insert into public.match_event_registration_attempts(
        id, match_event_id, user_id, requested_at, outcome,
        registration_id, registration_source
      )
      select ledger.attempt_id, '${eventId}', ledger.user_id,
             pg_catalog.clock_timestamp(), 'expired', ledger.registration_id, 'member'
        from ${ledgerTable} ledger;

      update public.match_event_registrations registration
         set current_attempt_id = ledger.attempt_id
        from ${ledgerTable} ledger
       where registration.id = ledger.registration_id;
      commit;`);

      await fixtureSql(
        `select public.process_match_event_registration_cutoff('${eventId}', false)`
      );
      const [ledgerSize] = await sqlRows(`select count(*)::int as registrations,
        count(*) filter (where lifecycle = 'accepted'
          and participation_status = 'playing')::int as playing
      from public.match_event_registrations where match_event_id = '${eventId}'`);
      expect(ledgerSize).toEqual({ registrations: 5000, playing: 4 });

      const fullLedgerExplain = `explain (analyze, timing off, summary on, format json)
      select pg_catalog.md5(pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_array(
          registration.id, registration.user_id, registration.lifecycle,
          registration.participation_status, registration.confirmed_generation,
          registration.required_generation, attempt.id, attempt.outcome,
          attempt.registration_source
        ) order by registration.id
      )::text) as ledger_fingerprint
      from public.match_event_registrations registration
      left join public.match_event_registration_attempts attempt
        on attempt.registration_id = registration.id
      where registration.match_event_id = '${eventId}'`;
      const boundedFingerprintExplain = `explain (analyze, timing off, summary on, format json)
      select public.match_result_entry_roster_fingerprint('${eventId}') as fingerprint`;
      const executionTimeMs = async (query: string): Promise<number> => {
        const [row] = await sqlRows(query, { timeoutMs: 30_000 });
        const planValue = row?.['QUERY PLAN'];
        const plan = Array.isArray(planValue) ? asRecord(planValue[0]) : asRecord(planValue);
        const duration = Number(plan['Execution Time']);
        expect(Number.isFinite(duration)).toBe(true);
        return duration;
      };
      await executionTimeMs(fullLedgerExplain);
      await executionTimeMs(boundedFingerprintExplain);
      const fullLedgerSamples: number[] = [];
      const boundedSamples: number[] = [];
      for (let sample = 0; sample < 3; sample += 1) {
        fullLedgerSamples.push(await executionTimeMs(fullLedgerExplain));
        boundedSamples.push(await executionTimeMs(boundedFingerprintExplain));
      }
      const median = (samples: readonly number[]) =>
        [...samples].sort((left, right) => left - right)[Math.floor(samples.length / 2)] ?? 0;
      const fullLedgerMs = median(fullLedgerSamples);
      const boundedFingerprintMs = median(boundedSamples);
      const speedup = fullLedgerMs / Math.max(boundedFingerprintMs, 0.001);
      console.info(
        `H3 5,000-row fingerprint benchmark: full-ledger=${fullLedgerMs.toFixed(2)}ms, ` +
          `bounded=${boundedFingerprintMs.toFixed(2)}ms, speedup=${speedup.toFixed(1)}x ` +
          '(required ≥10x; statement_timeout=30,000ms)'
      );
      expect(speedup).toBeGreaterThanOrEqual(10);

      const [quartetMember] = await sqlRows(`select id::text from public.match_event_registrations
      where match_event_id = '${eventId}' and lifecycle = 'accepted'
        and participation_status = 'playing' order by accepted_order limit 1`);
      const quartetRegistrationId = String(quartetMember?.['id']);
      await fixtureSql(`alter table public.match_event_registrations disable trigger match_registration_final_state;
      update public.match_event_registrations set participation_status = 'reserve_not_playing'
        where id = '${quartetRegistrationId}';
      alter table public.match_event_registrations enable trigger match_registration_final_state;`);

      const [ineligible] = await sqlRows(
        'select public.process_match_result_lifecycle_alerts(1, 1) as result',
        { timeoutMs: 10_000 }
      );
      expect(asRecord(ineligible?.['result'])).toMatchObject({ entry_ready: 0, failed: 0 });
      const [stored] = await sqlRows(`select roster_fingerprint, terminal_outcome
      from public.match_result_alert_processing_state
      where alert_kind = 'entry_ready'
        and candidate_id = '${eventId}' and candidate_version = 0`);
      expect(stored).toMatchObject({
        terminal_outcome: 'ineligible',
        roster_fingerprint: expect.any(String)
      });

      await fixtureSql(`alter table public.match_event_registrations disable trigger match_registration_final_state;
      update public.match_event_registrations set participation_status = 'playing'
        where id = '${quartetRegistrationId}';
      alter table public.match_event_registrations enable trigger match_registration_final_state;`);
      const [reactivatedState] = await sqlRows(`select queue.active,
        public.match_result_entry_roster_fingerprint('${eventId}') as fingerprint
      from public.match_result_alert_entry_ready_queue queue
      where queue.match_event_id = '${eventId}'`);
      expect(reactivatedState?.['active']).toBe(true);
      expect(reactivatedState?.['fingerprint']).not.toBe(stored?.['roster_fingerprint']);

      const [eligible] = await sqlRows(
        'select public.process_match_result_lifecycle_alerts(1, 1) as result',
        { timeoutMs: 10_000 }
      );
      expect(asRecord(eligible?.['result'])).toMatchObject({ entry_ready: 1, failed: 0 });
      expect(
        (await resultAlerts(eventId)).filter(
          (row) => row['event_key'] === `result.entry_ready:${eventId}`
        )
      ).toHaveLength(1);
    });
  }
);
