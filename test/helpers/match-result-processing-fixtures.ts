import { asRecord, fixtureSql, isRecord, sqlRows } from './match-registration-sql';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertFixtureIdentity(proposalId: string, version: number): void {
  if (!uuidPattern.test(proposalId)) throw new Error('Invalid result proposal fixture ID');
  if (!Number.isSafeInteger(version) || version < 1)
    throw new Error('Invalid result proposal fixture version');
}

/** Set version and pointer deadline together using only the trusted DB clock. */
export async function setResultReviewDeadlineOffset(
  proposalId: string,
  version: number,
  offsetSeconds: number
): Promise<string> {
  const [deadline] = await setResultReviewDeadlineOffsets([{ proposalId, version, offsetSeconds }]);
  return deadline!;
}

export type ResultReviewDeadlineFixture = {
  proposalId: string;
  version: number;
  offsetSeconds: number;
};

/**
 * Batch form of setResultReviewDeadlineOffset: one trigger-bypass window and one
 * verification query for many owned versions. Rows are updated in input order and
 * each deadline reads the trusted DB clock when its own row is written, exactly as
 * sequential single calls would. Returns deadlines in input order.
 */
export async function setResultReviewDeadlineOffsets(
  fixtures: readonly ResultReviewDeadlineFixture[]
): Promise<string[]> {
  if (fixtures.length === 0) throw new Error('Result deadline fixture batch must not be empty');
  for (const { proposalId, version, offsetSeconds } of fixtures) {
    assertFixtureIdentity(proposalId, version);
    if (!Number.isSafeInteger(offsetSeconds) || Math.abs(offsetSeconds) > 2_592_000)
      throw new Error('Result deadline fixture offset must be within 30 days');
  }
  const fixtureValues = fixtures
    .map(
      ({ proposalId, version, offsetSeconds }, ordinal) =>
        `(${ordinal}, '${proposalId}'::uuid, ${version}, ${offsetSeconds})`
    )
    .join(',\n        ');

  await fixtureSql(`
    alter table public.match_event_result_proposal_versions
      disable trigger match_result_proposal_version_immutable;
    alter table public.match_event_result_proposals
      disable trigger match_result_proposal_transition_guard;
  `);
  try {
    await fixtureSql(`
    do $result_deadline_fixture$
    declare
      v_fixture record;
      v_deadline timestamptz;
    begin
      for v_fixture in
        select fixture.proposal_id, fixture.version, fixture.offset_seconds
          from (values
        ${fixtureValues}
          ) fixture(ordinal, proposal_id, version, offset_seconds)
         order by fixture.ordinal
      loop
        v_deadline := pg_catalog.clock_timestamp()
          + pg_catalog.make_interval(secs => v_fixture.offset_seconds);
        update public.match_event_result_proposal_versions
           set submitted_at = v_deadline - interval '48 hours',
               review_deadline_at = v_deadline
         where proposal_id = v_fixture.proposal_id and version = v_fixture.version;
        if not found then raise exception 'RESULT_FIXTURE_VERSION_NOT_FOUND'; end if;
        update public.match_event_result_proposals
           set submitted_at = v_deadline - interval '48 hours',
               review_deadline_at = v_deadline
         where id = v_fixture.proposal_id and active_version = v_fixture.version;
        if not found then raise exception 'RESULT_FIXTURE_POINTER_NOT_FOUND'; end if;
      end loop;
    end
    $result_deadline_fixture$;
    `);
  } finally {
    await fixtureSql(`
    alter table public.match_event_result_proposals
      enable trigger match_result_proposal_transition_guard;
    alter table public.match_event_result_proposal_versions
      enable trigger match_result_proposal_version_immutable;
    `);
  }

  const rows = await sqlRows(`
    select p.review_deadline_at::text as deadline,
           p.submitted_at + interval '48 hours' = p.review_deadline_at as exact_48_hours
      from (values
        ${fixtureValues}
      ) fixture(ordinal, proposal_id, version, offset_seconds)
      left join public.match_event_result_proposals p
        on p.id = fixture.proposal_id and p.active_version = fixture.version
     order by fixture.ordinal
  `);
  if (rows.length !== fixtures.length || rows.some((row) => row['exact_48_hours'] !== true))
    throw new Error('Result deadline fixture did not preserve the 48-hour contract');
  return rows.map((row) => String(row['deadline']));
}

export async function processDueMatchEventResults(limit = 25): Promise<Record<string, unknown>> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new Error('Result processor fixture limit must be between 1 and 100');
  const [row] = await sqlRows(`select public.process_due_match_event_results(${limit}) as result`);
  if (!row || !isRecord(row['result']))
    throw new Error('Result processor returned no JSON receipt');
  return asRecord(row['result']);
}

/** Re-enable a failed fixture version without changing the real DB clock. */
export async function makeResultProcessingRetryDue(
  proposalId: string,
  version: number
): Promise<void> {
  assertFixtureIdentity(proposalId, version);
  await fixtureSql(`
    update public.match_event_result_processing_state
       set next_attempt_at = pg_catalog.clock_timestamp(),
           updated_at = pg_catalog.clock_timestamp()
     where proposal_id = '${proposalId}' and proposal_version = ${version}
  `);
}

/** Move owned lifecycle-alert retry markers behind trusted DB time for a test turn. */
export async function makeMatchResultAlertRetriesDue(
  kind: 'deadline' | 'entry_ready',
  candidateIds: readonly string[],
  version = kind === 'deadline' ? 1 : 0
): Promise<void> {
  if (candidateIds.length === 0 || candidateIds.some((id) => !uuidPattern.test(id)))
    throw new Error('Invalid lifecycle alert fixture IDs');
  if (!Number.isSafeInteger(version) || version < 0)
    throw new Error('Invalid lifecycle alert fixture version');

  const ids = candidateIds.map((id) => `'${id}'`).join(', ');
  const queueUpdate =
    kind === 'deadline'
      ? `update public.match_result_alert_deadline_queue
         set next_attempt_at = pg_catalog.clock_timestamp() - interval '1 second'
       where proposal_id = any(array[${ids}]::uuid[]) and proposal_version = ${version};`
      : `update public.match_result_alert_entry_ready_queue
         set next_attempt_at = pg_catalog.clock_timestamp() - interval '1 second'
       where match_event_id = any(array[${ids}]::uuid[]);`;

  await fixtureSql(`
    ${queueUpdate}
    update public.match_result_alert_processing_state
       set next_attempt_at = pg_catalog.clock_timestamp() - interval '1 second',
           updated_at = pg_catalog.clock_timestamp()
     where alert_kind = '${kind}'
       and candidate_id = any(array[${ids}]::uuid[])
       and candidate_version = ${version};
  `);
}

/** Advance the fixture-only scheduler clock without changing the database wall clock. */
export async function advanceTrustedResultSchedulerClock(intervalSeconds = 60): Promise<void> {
  if (!Number.isSafeInteger(intervalSeconds) || intervalSeconds < 1 || intervalSeconds > 3600)
    throw new Error('Scheduler clock fixture interval must be between 1 and 3600 seconds');
  await fixtureSql(`insert into public.match_result_alert_test_clock(singleton, frozen_at)
    values (true, pg_catalog.clock_timestamp() + pg_catalog.make_interval(secs => ${intervalSeconds}))
    on conflict (singleton) do update
      set frozen_at = public.match_result_alert_test_clock.frozen_at
        + pg_catalog.make_interval(secs => ${intervalSeconds})`);
}

/** Seed stale v1 retry metadata so correction-reset behavior stays observable. */
export async function seedResultProcessingBackoff(
  proposalId: string,
  version: number
): Promise<void> {
  assertFixtureIdentity(proposalId, version);
  await fixtureSql(`
    insert into public.match_event_result_processing_state(
      proposal_id, proposal_version, attempted_at, attempt_count, failure_count,
      last_failure_at, last_failure_code, last_failure_message, next_attempt_at,
      updated_at
    ) values (
      '${proposalId}', ${version}, pg_catalog.clock_timestamp(), 8, 3,
      pg_catalog.clock_timestamp(), 'P0001',
      'Automatic result confirmation failed; retry is scheduled.',
      pg_catalog.clock_timestamp() + interval '5 minutes', pg_catalog.clock_timestamp()
    )
    on conflict (proposal_id) do update
      set proposal_version = excluded.proposal_version,
          attempted_at = excluded.attempted_at,
          attempt_count = excluded.attempt_count,
          failure_count = excluded.failure_count,
          last_failure_at = excluded.last_failure_at,
          last_failure_code = excluded.last_failure_code,
          last_failure_message = excluded.last_failure_message,
          next_attempt_at = excluded.next_attempt_at,
          updated_at = excluded.updated_at
  `);
}

/** Install a failure isolated to one owned confirmation fixture. */
export async function installResultConfirmationFailure(
  proposalId: string
): Promise<() => Promise<void>> {
  if (!uuidPattern.test(proposalId)) throw new Error('Invalid result proposal fixture ID');
  const suffix = crypto.randomUUID().replaceAll('-', '');
  const functionName = `paf_result_failure_${suffix}`;
  const triggerName = `paf_result_failure_trigger_${suffix}`;
  await fixtureSql(`
    create function public.${functionName}()
    returns trigger language plpgsql set search_path = '' as $$
    begin
      raise exception using errcode = 'P0001', message = 'FIXTURE_RESULT_CONFIRMATION_FAILURE';
    end $$;
    create trigger ${triggerName}
      after insert on public.match_event_result_confirmations
      for each row when (new.proposal_id = '${proposalId}'::uuid)
      execute function public.${functionName}();
  `);
  return async () => {
    await fixtureSql(`
      drop trigger if exists ${triggerName} on public.match_event_result_confirmations;
      drop function if exists public.${functionName}();
    `);
  };
}

/** Install a failure at the rating-projection stage, isolated to one owned confirmation fixture. */
export async function installRatingProjectionFailure(
  proposalId: string
): Promise<() => Promise<void>> {
  if (!uuidPattern.test(proposalId)) throw new Error('Invalid result proposal fixture ID');
  const suffix = crypto.randomUUID().replaceAll('-', '');
  const functionName = `paf_rating_failure_${suffix}`;
  const triggerName = `paf_rating_failure_trigger_${suffix}`;
  await fixtureSql(`
    create function public.${functionName}()
    returns trigger language plpgsql set search_path = '' as $$
    begin
      raise exception using errcode = 'P0001', message = 'FIXTURE_RATING_PROJECTION_FAILURE';
    end $$;
    create trigger ${triggerName}
      before insert on public.player_rating_events
      for each row when (new.game_group_id = '${proposalId}'::uuid)
      execute function public.${functionName}();
  `);
  return async () => {
    await fixtureSql(`
      drop trigger if exists ${triggerName} on public.player_rating_events;
      drop function if exists public.${functionName}();
    `);
  };
}

/** Pause the confirmation audit for one fixture to expose lock races. */
export async function installResultConfirmationAuditPause(
  proposalId: string
): Promise<() => Promise<void>> {
  if (!uuidPattern.test(proposalId)) throw new Error('Invalid result proposal fixture ID');
  const suffix = crypto.randomUUID().replaceAll('-', '');
  const functionName = `paf_result_pause_${suffix}`;
  const triggerName = `paf_result_pause_trigger_${suffix}`;
  await fixtureSql(`
    create function public.${functionName}()
    returns trigger language plpgsql set search_path = '' as $$
    begin
      perform pg_catalog.pg_sleep(5);
      return new;
    end $$;
    create trigger ${triggerName}
      before insert on public.match_event_audit_log
      for each row when (
        new.action = 'result_confirmed'
        and new.after_data ->> 'proposal_id' = '${proposalId}'
      )
      execute function public.${functionName}();
  `);
  return async () => {
    await fixtureSql(`
      drop trigger if exists ${triggerName} on public.match_event_audit_log;
      drop function if exists public.${functionName}();
    `);
  };
}
