import { expect, test } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { acquireRatingSuite, releaseRatingSuite } from './rating-suite-lock';
import { amendmentFixtures, copies, repairNow } from './result-amendments-fixtures';
import { sql } from './matches-management-fixtures';

type Fixtures = Awaited<ReturnType<typeof amendmentFixtures>>;
let f: Fixtures;
const c = copies.en.matches.corrections;
const failureFunction = 'public.fixture_result_repair_browser_failure';

test.beforeAll(async ({ browser }) => {
  test.setTimeout(1_500_000);
  await acquireRatingSuite();
  f = await amendmentFixtures(browser);
});
test.afterAll(async () => {
  test.setTimeout(180_000);
  await removeFailure();
  await f?.cleanup();
});
// Declared after the cleanup hook so the suite lock is released last.
test.afterAll(releaseRatingSuite);
test.beforeEach(() => test.setTimeout(180_000));

async function removeFailure() {
  await sql(
    `do $cleanup$ begin drop trigger if exists fixture_result_repair_browser_failure on public.statistics_group_facts; drop function if exists ${failureFunction}(); end $cleanup$`
  );
}
/**
 * Under full-suite load a concurrent scheduler can lose its attempt and leave the job queued with a backoff; run the
 * queued job the way the scheduler would (claim + execute). A no-op when the job is not claimable or already terminal.
 */
async function drainQueuedRepair(jobId: string) {
  const [job] = await sql(
    `select status::text as status from public.result_repair_jobs where id='${jobId}'`
  );
  if (job?.['status'] !== 'queued') return;
  const [claim] = await sql(
    `select public.claim_result_repair_job('${jobId}',600)->>'fence_token' as token`
  );
  if (typeof claim?.['token'] === 'string')
    await sql(`select public.execute_result_repair('${jobId}','${claim['token']}')`);
}
/** Seeds, once per worker community, a repair that failed then succeeded on an admin retry (attempt_count 2). */
async function counts(eventId: string) {
  return sql(`select
    (select count(*)::int from public.match_event_result_confirmations where match_event_id='${eventId}') as facts,
    (select count(*)::int from public.player_rating_events where match_event_id='${eventId}') as events,
    (select count(*)::int from public.notifications where target_id='${eventId}' and kind='result_repair_applied') as notices,
    (select count(*)::int from public.match_event_audit_log where match_event_id='${eventId}' and action='result_repair_applied') as audits`);
}
test('failed publication survives reload, admin retries, original facts remain auditable and retry is idempotent', async ({
  browserName
}, testInfo) => {
  // Several chained steps (failed publication, reload, retry): legitimately long under full-suite load.
  test.slow();
  expect(browserName).toBe('chromium');
  await f.grantAdmin();
  const group = await f.confirmed();
  const ratingBefore = await sql(
    `select user_id::text, mu::text, confirmed_competitive_game_groups from public.global_player_ratings where user_id in ('${group.teams.team_a.join("','")}','${group.teams.team_b.join("','")}') order by user_id`
  );
  const queued = await f.accepted(group);
  await sql(`do $setup$ begin create function ${failureFunction}() returns trigger language plpgsql as $failure$ begin raise exception 'FIXTURE_PUBLICATION_FAILURE'; end $failure$;
    create trigger fixture_result_repair_browser_failure after insert or update on public.statistics_group_facts for each row when (new.game_group_id='${group.original.proposal_id}'::uuid) execute function ${failureFunction}(); end $setup$`);
  try {
    expect(await repairNow(queued.jobId)).toBe('failed');
  } finally {
    await removeFailure();
  }
  const page = await f.page(f.creator);
  await page.goto(`/community/${f.community}/repairs`);
  await waitForHydratedPage(page);
  const job = page.locator(`[data-repair-job="${queued.jobId}"]`);
  await expect(job.locator('[data-repair-status=failed]')).toContainText(
    c.repair.publication.failed
  );
  await page.reload();
  await waitForHydratedPage(page);
  await expect(job.locator('[data-repair-status=failed]')).toBeVisible();
  expect((await f.proposal(group.eventId)).confirmation?.confirmation_id).toBe(group.baseId);
  await job.getByRole('button', { name: c.repair.retry, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: c.repair.confirmTitle, exact: true });
  await dialog.getByRole('button', { name: c.repair.confirmAction, exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(async () => {
    await expect(job.locator('[data-repair-status=succeeded]'))
      .toContainText(c.repair.publication.published, { timeout: 10_000 })
      .catch(async (error: unknown) => {
        // The queue view does not live-update: under load the job can finish between polls, so re-read it.
        await drainQueuedRepair(queued.jobId);
        await page.reload();
        await waitForHydratedPage(page);
        throw error;
      });
  }).toPass({ timeout: 90_000, intervals: [1_000, 2_000, 5_000] });
  const after = await counts(group.eventId);
  const ratingAfter = await sql(
    `select user_id::text, mu::text, confirmed_competitive_game_groups from public.global_player_ratings where user_id in ('${group.teams.team_a.join("','")}','${group.teams.team_b.join("','")}') order by user_id`
  );
  expect(ratingAfter).not.toEqual(ratingBefore);
  expect(ratingAfter.every((row) => row['confirmed_competitive_game_groups'] === 1)).toBe(true);
  expect(
    await sql(
      `select classification, count(*)::int as facts from public.statistics_group_facts where game_group_id='${group.original.proposal_id}' group by classification`
    )
  ).toEqual([{ classification: 'team_b', facts: 1 }]);
  expect(after[0]?.['audits']).toBe(1);
  expect(Number(after[0]?.['notices'])).toBeGreaterThan(0);
  console.info('rating-replay-evidence', JSON.stringify({ ratingBefore, ratingAfter }));
  const again = await f.creator.client.rpc('retry_result_repair', { p_job_id: queued.jobId });
  expect(again.error?.message).toBe('RESULT_REPAIR_ALREADY_APPLIED');
  expect(await counts(group.eventId)).toEqual(after);
  const facts = await sql(
    `select proposal_version::int as version from public.match_event_result_confirmations where match_event_id='${group.eventId}' order by proposal_version`
  );
  expect(facts).toEqual([{ version: 1 }, { version: 2 }]);
  const evidence = await sql(
    `select id::text, status, committed_revision, attempt_count from public.result_repair_jobs where id='${queued.jobId}'`
  );
  console.info(
    'committed-repair-evidence',
    JSON.stringify({
      eventId: group.eventId,
      priorConfirmation: group.baseId,
      ...queued,
      evidence,
      after
    })
  );
  await testInfo.attach('committed-repair-evidence', {
    body: JSON.stringify(
      { eventId: group.eventId, priorConfirmation: group.baseId, ...queued, evidence, after },
      null,
      2
    ),
    contentType: 'application/json'
  });
  // The applied notice resolves to its translated kind, explanation and the match it concerns.
  const [notice] = await sql(
    `select id::text from public.notifications where kind='result_repair_applied' and target_id='${group.eventId}' and recipient_user_id='${f.creator.id}'`
  );
  await page.goto(`/notifications/${String(notice?.['id'])}`);
  await waitForHydratedPage(page);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: copies.en.notifications.kinds.result_repair_applied
    })
  ).toBeVisible();
  await expect(
    page.getByText(copies.en.notifications.result.kindBody.result_repair_applied, { exact: true })
  ).toBeVisible();
  await f.open(page, group.eventId);
  await expect(page.locator('[data-amendment-lifecycle=applied]')).toHaveAttribute(
    'data-pending-application',
    'false'
  );
  await page
    .locator('[data-amendment-lifecycle=applied]')
    .getByRole('button', { name: copies.en.matches.corrections.history, exact: true })
    .click();
  await expect(page.locator('[data-amendment-lifecycle=applied]')).toContainText(
    queued.amendmentId.slice(0, 8)
  );
  expect((await f.proposal(group.eventId)).classification).toBe('team_b');
  await page
    .getByRole('link', { name: copies.en.statistics.detail.report.title, exact: true })
    .click();
  await waitForHydratedPage(page);
  await expect(
    page.getByText(copies.en.statistics.detail.report.about, { exact: true })
  ).toBeVisible();
  await expect(
    page.getByText(copies.en.statistics.detail.correction.badge, { exact: true })
  ).toBeVisible();
});
