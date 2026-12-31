import { expect, test, type Page } from '@playwright/test';
import { returnToPage, waitForHydratedPage } from './auth-helpers';
import { copies, fill, resultFixtures } from './matches-results-fixtures';

// PAF-167: two separately authenticated BrowserContexts stay mounted; one acts, the other shows it
// on return to the page, with no manual reload (PAF-423: a mounted page never reads on a timer).

type Fixtures = Awaited<ReturnType<typeof resultFixtures>>;
// One read after the return, on a loaded stack.
const READ_BUDGET_MS = 15_000;
const m = copies.en.matches;
// The Players page's summary line is where a mounted client sees the counts.
const playing = (count: number) => new RegExp(`· ${fill(m.players.playing_other, { count })}$`);
// A player alone in a filling group is not a reserve: the group's card says what it needs.
const oneInFillingGroup = fill(m.detail.pill.needs_other, { count: 3 });
async function openPlayers(page: Page, eventId: string) {
  await page.goto(`/matches/${eventId}/players`);
  await waitForHydratedPage(page);
}
/** A finger pulling the page down from its top, far enough to read again. */
async function pullDown(page: Page) {
  await page.getByRole('heading', { level: 1 }).evaluate((target) => {
    const fire = (type: string, clientY: number) => {
      const touch = new Touch({ identifier: 1, target, clientX: 100, clientY });
      target.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          touches: type === 'touchend' ? [] : [touch],
          changedTouches: [touch]
        })
      );
    };
    fire('touchstart', 100);
    fire('touchmove', 220);
    fire('touchend', 220);
  });
}
let f: Fixtures;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  f = await resultFixtures(browser, { memberCount: 12 });
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  await f?.cleanup();
});

test.beforeEach(() => test.setTimeout(180_000));

test('a join in one client reaches the organizer view without a reload', async ({
  browserName
}) => {
  expect(browserName).toBe('chromium');
  const eventId = await f.event(4);
  const organizer = await f.page(f.creator);
  await openPlayers(organizer, eventId);
  await expect(organizer.getByText(playing(4))).toBeVisible();

  const joiner = await f.page(f.members[8]!);
  await f.open(joiner, eventId);
  await joiner.getByRole('button', { name: copies.en.matchRegistration.join.button }).click();
  await expect(joiner.getByText(copies.en.matchRegistration.feedback.accepted)).toHaveCount(1);

  await returnToPage(organizer);
  await expect(organizer.getByText(oneInFillingGroup)).toBeVisible({ timeout: READ_BUDGET_MS });
});

test('pulling down in the installed app shows what another client did', async ({ browserName }) => {
  expect(browserName).toBe('chromium');
  const eventId = await f.event(4);
  const organizer = await f.page(f.creator);
  await organizer.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true })
  );
  await openPlayers(organizer, eventId);
  await expect(organizer.getByText(playing(4))).toBeVisible();

  const joiner = await f.page(f.members[9]!);
  await f.open(joiner, eventId);
  await joiner.getByRole('button', { name: copies.en.matchRegistration.join.button }).click();
  await expect(joiner.getByText(copies.en.matchRegistration.feedback.accepted)).toHaveCount(1);

  await pullDown(organizer);
  await expect(organizer.getByText(oneInFillingGroup)).toBeVisible({ timeout: READ_BUDGET_MS });
});

test('a withdrawal promotes the Reserve into the second quartet and the cutoff forms the groups in every mounted client', async ({
  browserName
}) => {
  expect(browserName).toBe('chromium');
  const reg = copies.en.matchRegistration;
  const eventId = await f.event(9);
  const reserve = f.members[7]!;
  const leaver = f.members[0]!;
  const group = (page: Page, number: number) =>
    page.getByRole('heading', { name: fill(m.card.group, { number }), exact: true });
  const reservePage = await f.page(reserve);
  await f.open(reservePage, eventId);
  await expect(group(reservePage, 3)).toBeVisible();
  const organizer = await f.page(f.creator);
  await openPlayers(organizer, eventId);
  await expect(organizer.getByText(playing(8))).toBeVisible();
  await expect(organizer.getByText(oneInFillingGroup)).toBeVisible();

  // Real withdrawal by a Playing member of the first quartet.
  const leaverPage = await f.page(leaver);
  await f.open(leaverPage, eventId);
  await leaverPage.getByRole('button', { name: m.management.leave, exact: true }).click();
  await leaverPage
    .getByRole('dialog')
    .getByRole('button', { name: m.management.confirm, exact: true })
    .click();
  await expect(leaverPage.getByRole('dialog')).toHaveCount(0);

  await returnToPage(organizer);
  await returnToPage(reservePage);
  // FIFO: the Reserve moves into the second quartet, in the organizer's and the Reserve's view alike.
  await expect(organizer.getByText(oneInFillingGroup)).toHaveCount(0, {
    timeout: READ_BUDGET_MS
  });
  await expect(reservePage.getByRole('heading', { name: reg.place.movedUpTitle })).toBeVisible({
    timeout: READ_BUDGET_MS
  });
  await expect(group(reservePage, 3)).toHaveCount(0);
  await expect(group(reservePage, 2)).toBeVisible();
  const promoted = await f.rpc(f.creator, 'list_match_event_registrations', {
    p_match_event_id: eventId
  });
  const placed = Array.isArray(promoted)
    ? promoted.filter(
        (row): row is { display_name: string; group_number: number | null } =>
          typeof row === 'object' && row !== null && 'display_name' in row && 'group_number' in row
      )
    : [];
  expect(placed.find((row) => row.display_name === reserve.name)?.group_number).toBe(2);

  // Group formation: the production cutoff processor finalizes both quartets for mounted clients.
  await f.cutoff(eventId);
  await returnToPage(reservePage);
  await expect(reservePage.getByText(reg.place.plansClosed)).toBeVisible({
    timeout: READ_BUDGET_MS * 2
  });
  await expect(group(reservePage, 2)).toBeVisible();
  expect(await f.notifications(reserve, 'match_registration_promoted', eventId)).toHaveLength(1);
});
