import { expect, test, type Page } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { copies, day, fill, leagueFixtures, sql, type Actor } from './leagues-fixtures';

// PAF-11 AC1/AC9/AC14 acceptance (U5.1): members create Fixed End Date and Manual Leagues
// through the real form, validation and Active-conflict guidance are visible, the list and
// detail expose Upcoming/Active/blocked states, and the one-Active rule holds end to end.
const l = copies.en.leagues;
test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

let f: Awaited<ReturnType<typeof leagueFixtures>>;
let member: Actor;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  f = await leagueFixtures(browser, { memberCount: 2, communityName: 'League Club' });
  member = f.members[0]!;
});
test.afterAll(async () => {
  test.setTimeout(120_000);
  await f?.cleanup();
});
test.beforeEach(() => {
  test.setTimeout(90_000);
});

const listUrl = () => `/community/${f.community}/leagues`;

async function openCreate(page: Page, locale: keyof typeof copies = 'en') {
  await page.goto(listUrl());
  await waitForHydratedPage(page);
  await page.getByRole('link', { name: copies[locale].leagues.list.create, exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: copies[locale].leagues.form.title })
  ).toBeVisible();
  await waitForHydratedPage(page);
}

async function submitCreate(page: Page) {
  await page.getByRole('button', { name: l.form.submit, exact: true }).click();
}

test('member creates an Upcoming Fixed End Date League and sees it in list and detail', async () => {
  const page = await f.page(member);
  // Member-reachable entry point from the Community tab (league entries left Home with D5), not
  // only an admin route.
  await page.goto('/community');
  await waitForHydratedPage(page);
  await expect(
    page.getByRole('link', { name: fill(l.entries.link, { community: 'League Club' }) })
  ).toBeVisible();
  await page
    .getByRole('link', { name: fill(l.entries.link, { community: 'League Club' }) })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'League Club' })).toBeVisible();
  await expect(page.getByRole('heading', { name: l.list.emptyTitle })).toBeVisible();

  await page.getByRole('link', { name: l.list.create, exact: true }).click();
  await waitForHydratedPage(page);
  await page.getByLabel(l.form.nameLabel, { exact: true }).fill('Autumn League');
  await page.getByLabel(l.form.startDateLabel, { exact: true }).fill(day(2));
  await page.getByLabel(l.form.endDateLabel, { exact: true }).fill(day(40));
  await expect(page.getByLabel(l.form.minimumLabel, { exact: true })).toHaveValue('1');
  await submitCreate(page);

  await expect(page).toHaveURL(/\/leagues\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Autumn League' })).toBeVisible();
  await expect(page.getByRole('heading', { name: l.page.notStartedTitle })).toBeVisible();
  await page.getByRole('button', { name: l.about.title }).click();
  await expect(page.getByText(l.detail.owner, { exact: true })).toBeVisible();
  const [row] = await sql(
    `select owner_id::text, end_mode::text, status::text, minimum_matches_for_final_award::text as minimum,
        timezone from public.leagues where community_id='${f.community}' and name='Autumn League'`
  );
  expect(row).toMatchObject({
    owner_id: member.id,
    end_mode: 'fixed_date',
    status: 'upcoming',
    minimum: '1',
    timezone: 'UTC'
  });

  await page.goto(listUrl());
  await waitForHydratedPage(page);
  const upcoming = page.getByRole('region', { name: l.list.upNext });
  await expect(upcoming.getByRole('link', { name: /Autumn League/ })).toBeVisible();
});

test('one Active League: conflict guidance, rejection and blocked-conflict resolution', async () => {
  const activeId = await f.createLeague(member, {
    name: 'Current League',
    endMode: 'manual',
    start: day(0)
  });
  const [active] = await sql(`select status::text from public.leagues where id='${activeId}'`);
  expect(active).toMatchObject({ status: 'active' });

  const page = await f.page(member);
  await openCreate(page);
  await expect(
    page.getByRole('link', { name: fill(l.form.active.title, { name: 'Current League' }) })
  ).toHaveAccessibleDescription(l.form.active.untilEnded);

  // A second League starting now cannot activate while the first remains Active: it is
  // created Upcoming and the blocked reason is visible in the list and on its detail.
  await page.getByLabel(l.form.nameLabel, { exact: true }).fill('Waiting League');
  await page.getByLabel(l.form.startDateLabel, { exact: true }).fill(day(0));
  await page.getByLabel(l.form.endDateLabel, { exact: true }).fill(day(20));
  await submitCreate(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Waiting League' })).toBeVisible();
  await expect(page.getByRole('heading', { name: l.page.notStartedTitle })).toBeVisible();
  await expect(page.getByText(l.blocked.active_league_exists, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: l.detail.manage, exact: true }).click();
  await expect(page.getByText(l.detail.activateHint, { exact: true })).toBeVisible();
  expect(
    await sql(
      `select name from public.leagues where community_id='${f.community}' and status='active'`
    )
  ).toEqual([{ name: 'Current League' }]);
  const waiting = page.url().split('/').pop()!;

  // The active League first, then Up next with the blocked reason.
  await page.goto(listUrl());
  await waitForHydratedPage(page);
  const headings = await page.getByRole('heading', { level: 2 }).allTextContents();
  expect(headings.indexOf('Current League')).toBeLessThan(headings.indexOf(l.list.upNext));
  const upcoming = page.getByRole('region', { name: l.list.upNext });
  await expect(upcoming.getByText(l.blocked.active_league_exists, { exact: true })).toBeVisible();

  // Closing the Active League frees the slot; the waiting one is NOT auto-promoted.
  await page.goto(`${listUrl()}/${activeId}`);
  await waitForHydratedPage(page);
  await page.getByRole('button', { name: l.detail.manage, exact: true }).click();
  await page.getByRole('button', { name: l.detail.close }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: l.detail.closeConfirm.confirm, exact: true })
    .click();
  await expect(page.getByText(l.detail.closedDone, { exact: true })).toBeVisible();

  await page.goto(`${listUrl()}/${waiting}`);
  await waitForHydratedPage(page);
  await expect(
    page.getByText(l.blocked.explicit_activation_required, { exact: true })
  ).toBeVisible();
  await page.getByRole('button', { name: l.detail.manage, exact: true }).click();
  await page.getByRole('button', { name: l.detail.activate }).click();
  await expect(page.getByText(l.detail.activated, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(l.page.everyoneZero);
  expect(
    await sql(
      `select name from public.leagues where community_id='${f.community}' and status='active'`
    )
  ).toEqual([{ name: 'Waiting League' }]);
});
