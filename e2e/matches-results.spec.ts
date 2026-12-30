import { chromium, expect, test, type Page } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import {
  copies,
  correctTeams,
  enterScore,
  fill,
  officialSnapshot,
  openRecord,
  resultFixtures,
  review,
  send,
  sql
} from './matches-results-fixtures';

let f: Awaited<ReturnType<typeof resultFixtures>>;
const r = copies.en.matches.results;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  f = await resultFixtures(browser);
});
test.afterAll(async () => {
  test.setTimeout(120_000);
  await f?.cleanup();
});
test.beforeEach(() => test.setTimeout(120_000));

/**
 * PAF-420: a wrong set stays on one row at 390px, with full touch targets. Only the forced scale
 * factor draws the 1.5px error border as a phone does; emulated pixel ratios snap it to 1px.
 */
async function expectWrongSetOnOneRow(signedIn: Page, id: string, baseURL: string) {
  const browser = await chromium.launch({ args: ['--force-device-scale-factor=2'] });
  try {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      storageState: await signedIn.context().storageState()
    });
    const page = await context.newPage();
    await openRecord(page, id);
    await page.getByRole('button', { name: r.entry.continue, exact: true }).click();
    const label = fill(r.setNumber, { number: 1 });
    const set = page.getByRole('group', { name: label, exact: true });
    const fields = [set.getByRole('textbox').nth(0), set.getByRole('textbox').nth(1)] as const;
    await fields[0].fill('6');
    await fields[1].fill('5');
    await fields[1].blur();
    await expect(fields[0]).toHaveAttribute('aria-invalid', 'true');
    const middles = await Promise.all(
      [set.getByText(label, { exact: true }), ...fields].map(async (part) => {
        const box = (await part.boundingBox())!;
        return box.y + box.height / 2;
      })
    );
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(1);
    const steppers = (await set.getByRole('button').all()).slice(0, 4);
    for (const target of [...fields, ...steppers]) {
      const box = (await target.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
  } finally {
    await browser.close();
  }
}

test('assign two groups and submit only one pending result', async ({ browserName }, info) => {
  expect(browserName).toBe('chromium');
  const id = await f.completedEvent();
  const before = await officialSnapshot(f.community);
  expect(before.filter((row) => row.kind === 'profiles')).toHaveLength(11);
  expect(before.filter((row) => row.kind === 'ratings')).toHaveLength(11);
  const notificationsBefore = await sql(`select id,kind,category,event_key,
      recipient_user_id::text as recipient_id
    from public.notifications where target_id='${id}' order by id`);
  const rosterQuery = `select id,user_id,accepted_order,participation_status from public.match_event_registrations where match_event_id='${id}' order by accepted_order,id`;
  const rosterBefore = await sql(rosterQuery);
  expect(rosterBefore).toHaveLength(8);
  const page = await f.page(f.creator);
  await f.open(page, id);
  await expect(page.getByText(copies.en.matches.detail.action.started)).toBeVisible();
  await page.getByRole('link', { name: r.title, exact: true }).click();
  await waitForHydratedPage(page);
  await page.getByRole('combobox', { name: r.groupLabel, exact: true }).selectOption('2');
  const groupTwo = await correctTeams(page);
  await expect(page.getByRole('button', { name: r.entry.continue, exact: true })).toBeEnabled();
  await page.getByRole('combobox', { name: r.groupLabel, exact: true }).selectOption('1');
  const teams = await correctTeams(page);
  expect(
    new Set([...teams.team_a, ...teams.team_b, ...groupTwo.team_a, ...groupTwo.team_b]).size
  ).toBe(8);
  await enterScore(page);
  await expect(page.getByText(r.verdict.draw, { exact: true })).toBeVisible();
  await review(page);
  await info.attach('manual-draw-review', {
    body: await page.screenshot({
      path: info.outputPath('manual-draw-review.png'),
      fullPage: true
    }),
    contentType: 'image/png'
  });
  await expectWrongSetOnOneRow(page, id, info.project.use.baseURL!);
  const stale = await f.page(f.creator);
  await openRecord(stale, id);
  await enterScore(stale);
  await review(stale);
  await send(page);
  await expect(page).toHaveURL(new RegExp(`/matches/${id}$`));
  await stale.getByRole('button', { name: r.entry.send, exact: true }).click();
  await expect(stale.getByText(r.errors.activeProposal, { exact: true })).toBeVisible();
  await expect(stale.getByRole('button', { name: r.reload, exact: true })).toBeVisible();
  await expect(stale.locator('form')).toContainText(fill(r.versionLabel, { version: 1 }));
  await expect(stale.getByRole('button', { name: r.entry.send, exact: true })).toHaveCount(0);
  const proposals = await f.rpc(f.creator, 'get_match_event_result_proposals', {
    p_match_event_id: id
  });
  expect(proposals).toEqual([
    expect.objectContaining({
      group_number: 1,
      version: 1,
      status: 'pending',
      teams: {
        team_a: teams.team_a.map((user_id) => expect.objectContaining({ user_id })),
        team_b: teams.team_b.map((user_id) => expect.objectContaining({ user_id }))
      },
      classification: 'draw',
      submitted_by_name: 'Management Host',
      court_label: 'Court 2',
      played_at_local: '2026-10-23 18:30:00',
      played_at_offset_seconds: 0,
      sets: [
        { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
        { position: 2, team_a_games: 4, team_b_games: 6, completed: true },
        { position: 3, team_a_games: 2, team_b_games: 1, completed: false }
      ]
    })
  ]);
  if (!Array.isArray(proposals)) throw new Error('Expected proposals array');
  const facts: Record<string, unknown> = proposals[0];
  expect(
    await sql(`select p.group_number::int as group_number, p.active_version::int as active_version, count(v.*)::int as versions
    from public.match_event_result_proposals p join public.match_event_result_proposal_versions v on v.proposal_id=p.id
    where p.match_event_id='${id}' group by p.group_number,p.active_version`)
  ).toEqual([{ group_number: 1, active_version: 1, versions: 1 }]);
  expect(
    Date.parse(String(facts.review_deadline_at)) - Date.parse(String(facts.submitted_at))
  ).toBe(48 * 3_600_000);
  expect(Date.parse(String(facts.played_at_utc))).toBe(Date.parse('2026-10-23T18:30:00Z'));
  expect(await officialSnapshot(f.community)).toEqual(before);
  expect(await sql(rosterQuery)).toEqual(rosterBefore);
  const notificationsAfter = await sql(`select id,kind,category,event_key,
      recipient_user_id::text as recipient_id
    from public.notifications where target_id='${id}' order by id`);
  const priorNotificationIds = new Set(
    notificationsBefore.map((notification) => notification['id'])
  );
  expect(
    notificationsAfter
      .filter((notification) => priorNotificationIds.has(notification['id']))
      .map(({ id: notificationId, kind, category, event_key, recipient_id }) => ({
        id: notificationId,
        kind,
        category,
        event_key,
        recipient_id
      }))
  ).toEqual(notificationsBefore);
  // The minute job can send the organizer "result entry ready" for this finished match at any point
  // of the test. It is not caused by the submission.
  const newNotifications = notificationsAfter.filter(
    (notification) =>
      !priorNotificationIds.has(notification['id']) && notification['kind'] !== 'result_entry_ready'
  );
  const expectedResultRecipients = [
    ...new Set([...teams.team_a, ...teams.team_b, f.creator.id])
  ].sort();
  expect(
    newNotifications
      .map(({ kind, category, event_key, recipient_id }) => ({
        kind,
        category,
        event_key,
        recipient_id
      }))
      .sort((left, right) => String(left.recipient_id).localeCompare(String(right.recipient_id)))
  ).toEqual(
    expectedResultRecipients.map((recipient_id) => ({
      kind: recipient_id === f.creator.id ? 'result_added' : 'result_review_needed',
      category: 'results',
      event_key: `result.submitted:${String(facts.proposal_id)}:v1`,
      recipient_id
    }))
  );
  await f.open(page, id);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: fill(r.groups.progress, { confirmed: 0, total: 2 })
    })
  ).toBeVisible();
  await info.attach('manual-pending-match-detail', {
    body: await page.screenshot({
      path: info.outputPath('manual-pending-match-detail.png'),
      fullPage: true
    }),
    contentType: 'image/png'
  });
  // Leagues (PAF-11) and standings (PAF-12) own the league_* tables; the statistics_* tables are the
  // PAF-13 projection storage. Nothing else stores standings or statistics.
  expect(
    await sql(
      `select table_name from information_schema.tables where table_schema='public' and table_name ~ '(standing|league|statistic)' order by table_name`
    )
  ).toEqual([
    { table_name: 'league_event_references' },
    { table_name: 'league_events' },
    { table_name: 'league_player_counters' },
    { table_name: 'league_process_attempts' },
    { table_name: 'league_projection_confirmations' },
    { table_name: 'league_standings_snapshots' },
    { table_name: 'leagues' },
    { table_name: 'statistics_config' },
    { table_name: 'statistics_daily_buckets' },
    { table_name: 'statistics_group_facts' },
    { table_name: 'statistics_league_positions' },
    { table_name: 'statistics_lifecycle_dirty' },
    { table_name: 'statistics_opponent_facts' },
    { table_name: 'statistics_pair_facts' },
    { table_name: 'statistics_participant_facts' },
    { table_name: 'statistics_participant_lifecycle' },
    { table_name: 'statistics_projection_control' },
    { table_name: 'statistics_rank_control' },
    { table_name: 'statistics_rank_dirty' },
    { table_name: 'statistics_rank_transitions' },
    { table_name: 'statistics_scope_summaries' }
  ]);
  await info.attach('observed-proposal-facts', {
    body: JSON.stringify(
      {
        id,
        teams,
        groupTwo,
        proposal: facts,
        officialRowsUnchanged: before.length,
        notificationsUnchanged: true
      },
      null,
      2
    ),
    contentType: 'application/json'
  });
  console.info(
    'PAF-7 observed walkthrough:',
    JSON.stringify({ id, teams, groupTwo, proposal: facts, officialRowsUnchanged: before.length })
  );
});
