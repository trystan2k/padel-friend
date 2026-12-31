import { expect, test, type Locator, type Page } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { watchBrowserErrors } from './browser-error-gate';
import { en, fill } from './matches-management-fixtures';
import { assertChipsStepAside } from './route-chrome';
import {
  A_ALL_TOTALS,
  SEED_GROUPS,
  linesFor,
  statisticsWorld,
  totalsOf,
  type Filter,
  type PlayerKey,
  type SeedGroup,
  type StatisticsWorld
} from './statistics-fixtures';

// PAF-13 U8 journeys. Real persisted data confirmed through the production finalizer; every
// expected figure comes from the hand-calculated oracle in statistics-fixtures.ts, never from
// the UI under test. Role/name locators, auto-retrying assertions (no sleeps) and a console
// error watcher on every journey.

const t = en.statistics;
let w: StatisticsWorld;
const pages = new Map<PlayerKey, Page>();
const drainErrors = new WeakMap<Page, () => string[]>();

test.describe.configure({ mode: 'serial' });
test.use({ serviceWorkers: 'block' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(420_000);
  w = await statisticsWorld(browser);
});
test.afterAll(async () => {
  test.setTimeout(240_000);
  await w?.cleanup();
});
test.beforeEach(() => test.setTimeout(180_000));

async function pageOf(key: PlayerKey): Promise<Page> {
  const cached = pages.get(key);
  if (cached) return cached;
  const page = await w.f.page(w.actors[key], 'en', 1280, 'light', 900);
  drainErrors.set(page, watchBrowserErrors(page));
  pages.set(key, page);
  return page;
}

/** Console errors, hydration errors and any HTTP >= 400 response fail the journey. */
function expectNoBrowserErrors(page: Page) {
  const errors = drainErrors.get(page)?.() ?? [];
  expect(errors, 'browser console, hydration and failed-resource errors').toEqual([]);
}

async function visit(page: Page, path: string) {
  await page.goto(path);
  await waitForHydratedPage(page);
}

const stat = (page: Page, label: string): Locator =>
  page
    .locator('dl > div')
    .filter({
      has: page
        .getByRole('term')
        .filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
    })
    .first();
async function expectStat(page: Page, label: string, value: string | number) {
  await expect(stat(page, label).locator('strong').first(), label).toHaveText(String(value));
}
const percent = (ratio: number) =>
  new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 }).format(ratio);

const playerPath = (key: PlayerKey, search = '') => `/players/${w.idOf(key)}${search}`;
const query = (filter: Filter) => {
  const params = new URLSearchParams();
  if (filter.community)
    params.set('communityId', filter.community === 'main' ? w.f.community : w.cross.communityId);
  if (filter.league) params.set('leagueId', w.leagues[filter.league].id);
  if (filter.type) params.set('type', filter.type);
  if (filter.from) params.set('from', filter.from);
  if (filter.through) params.set('through', filter.through);
  const text = params.toString();
  return text ? `?${text}` : '';
};

async function expectPlayerTotals(page: Page, filter: Filter) {
  const totals = totalsOf(linesFor('A', filter));
  await expectStat(page, 'Matches played', totals.groups);
  await expectStat(page, 'Wins', totals.wins);
  await expectStat(page, 'Losses', totals.losses);
  await expectStat(page, 'Draws', totals.draws);
  await expectStat(page, 'Incomplete results', totals.incomplete);
  await expectStat(page, 'Sets won', totals.setsWon);
  await expectStat(page, 'Sets lost', totals.setsLost);
  await expectStat(page, 'Games won', totals.gamesWon);
  await expectStat(page, 'Games lost', totals.gamesLost);
  const decided = totals.wins + totals.losses + totals.draws;
  if (decided > 0) await expectStat(page, 'Win rate', percent(totals.wins / decided));
}

const groupsOf = (filter: Filter): SeedGroup[] =>
  SEED_GROUPS.filter((group) => {
    if (filter.community && group.community !== filter.community) return false;
    if (filter.league && (group.league !== filter.league || group.classification === 'incomplete'))
      return false;
    if (filter.type && group.type !== filter.type) return false;
    const day = group.at.slice(0, 10);
    return !(filter.from && day < filter.from) && !(filter.through && day > filter.through);
  });

async function expectCommunityTotals(page: Page, filter: Filter) {
  const groups = groupsOf({ ...filter, community: 'main' });
  await expectStat(page, 'Matches played', groups.length);
  await expectStat(page, 'Competitive', groups.filter((g) => g.type === 'competitive').length);
  await expectStat(page, 'Friendly', groups.filter((g) => g.type === 'friendly').length);
  await expectStat(
    page,
    'With a winner',
    groups.filter((g) => g.classification.startsWith('team')).length
  );
  await expectStat(page, 'Draws', groups.filter((g) => g.classification === 'draw').length);
  await expectStat(
    page,
    'Incomplete',
    groups.filter((g) => g.classification === 'incomplete').length
  );
}

// --- AC2/AC3: navigation chain with preserved scope --------------------------------------

test('dashboard to player, partner pair, opponent head-to-head and group detail keep the scope', async () => {
  const page = await pageOf('A');
  await visit(page, '/dashboard');
  await page.getByRole('link', { name: t.player.myStatistics }).click();
  await expect(page).toHaveURL(new RegExp(`/players/${w.idOf('A')}$`));
  await waitForHydratedPage(page);
  await expectPlayerTotals(page, {});
  expect(totalsOf(linesFor('A')), 'oracle matches the literal hand calculation').toEqual(
    A_ALL_TOTALS
  );

  const scope: Filter = { community: 'main', type: 'competitive' };
  await visit(page, playerPath('A', query(scope)));
  await expectPlayerTotals(page, scope);
  const partnersTable = page.getByRole('table', { name: /Partners/ });
  await partnersTable.getByRole('link', { name: new RegExp(w.nameOf('B')) }).click();
  await expect(page).toHaveURL(new RegExp(`/partners/${w.idOf('B')}\\?`));
  await expect(page).toHaveURL(/type=competitive/);
  await expect(page).toHaveURL(new RegExp(`communityId=${w.f.community}`));
  await waitForHydratedPage(page);
  const pair = linesFor('A', scope).filter((line) => line.partner === 'B');
  const pairTotals = totalsOf(pair);
  // GrkSH: centred "Partnership" bar title; the partner's name leads the identity block.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.relationships.pair.title);
  await expect(
    page.getByRole('main').getByText(w.nameOf('B'), { exact: true }).first()
  ).toBeVisible();
  await assertChipsStepAside(page, 'pair statistics');
  await expectStat(page, 'Matches together', pairTotals.groups);
  await expectStat(page, 'Wins', pairTotals.wins);
  await expectStat(page, 'Incomplete results', pairTotals.incomplete);

  await page.getByRole('link', { name: t.relationships.backToPlayer }).click();
  await expect(page).toHaveURL(/type=competitive/);
  await waitForHydratedPage(page);
  await expectPlayerTotals(page, scope);

  const opponentsTable = page.getByRole('table', { name: /Opponents/ });
  await opponentsTable.getByRole('link', { name: new RegExp(w.nameOf('C')) }).click();
  await expect(page).toHaveURL(new RegExp(`/opponents/${w.idOf('C')}\\?`));
  await waitForHydratedPage(page);
  const meetings = linesFor('A', scope).filter((line) => line.opponents.includes('C'));
  const h2h = totalsOf(meetings);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.relationships.opponent.title);
  await expect(
    page.getByRole('main').getByText(w.nameOf('C'), { exact: true }).first()
  ).toBeVisible();
  await assertChipsStepAside(page, 'opponent statistics');
  await expectStat(page, 'Meetings', h2h.groups);
  await expectStat(page, 'Wins', h2h.wins);
  await expectStat(page, 'Losses', h2h.losses);
  await expectStat(page, 'Games won', h2h.gamesWon);
  await expectStat(page, 'Games lost', h2h.gamesLost);

  await page
    .getByRole('link', { name: /View match played on/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/matches\/[0-9a-f-]+\/groups\/[0-9a-f-]+$/);
  await waitForHydratedPage(page);
  await expect(page.getByText(t.detail.report.title, { exact: true })).toBeVisible();
  expectNoBrowserErrors(page);
});

// --- AC4: filters, deep links, reload, back/forward --------------------------------------

test('community filters apply through the form, write the URL and replay on back/forward', async () => {
  const page = await pageOf('A');
  const base = `/community/${w.f.community}/statistics`;
  await visit(page, base);
  await expectCommunityTotals(page, {});
  const form = page.getByRole('form', { name: t.filters.title });

  await form
    .getByLabel(t.filters.league)
    .selectOption({ label: fill(t.filters.activeLeague, { name: w.leagues.active.name }) });
  await form.getByRole('button', { name: t.filters.apply }).click();
  await expect(page).toHaveURL(new RegExp(`leagueId=${w.leagues.active.id}`));
  await expectCommunityTotals(page, { league: 'active' });
  await expectStat(
    page,
    'Matches in the active ranking',
    groupsOf({ community: 'main', league: 'active' }).length
  );

  await form
    .getByLabel(t.filters.league)
    .selectOption({ label: fill(t.filters.historicalLeague, { name: w.leagues.closed.name }) });
  await form.getByRole('button', { name: t.filters.apply }).click();
  await expect(page).toHaveURL(new RegExp(`leagueId=${w.leagues.closed.id}`));
  await expectCommunityTotals(page, { league: 'closed' });

  await form.getByLabel(t.filters.league).selectOption({ label: t.filters.noLeague });
  await form.getByRole('radio', { name: t.filters.types.competitive }).check();
  await form.getByLabel(t.filters.from).fill('2026-09-15');
  await form.getByLabel(t.filters.through).fill('2026-10-05');
  await form.getByRole('button', { name: t.filters.apply }).click();
  await expect(page).toHaveURL(/type=competitive/);
  await expect(page).toHaveURL(/from=2026-09-15/);
  const dated: Filter = { type: 'competitive', from: '2026-09-15', through: '2026-10-05' };
  await expectCommunityTotals(page, dated);

  await page.goBack();
  await waitForHydratedPage(page);
  await expect(page).toHaveURL(new RegExp(`leagueId=${w.leagues.closed.id}`));
  await expectCommunityTotals(page, { league: 'closed' });
  await page.goForward();
  await waitForHydratedPage(page);
  await expectCommunityTotals(page, dated);
  await page.reload();
  await waitForHydratedPage(page);
  await expectCommunityTotals(page, dated);

  await form.getByRole('button', { name: t.filters.reset }).click();
  await expect(page).not.toHaveURL(/type=/);
  await expectCommunityTotals(page, {});
  expectNoBrowserErrors(page);
});
