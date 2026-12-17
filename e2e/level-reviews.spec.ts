import { expect, test, type Page } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import {
  adjustmentCount,
  cleanupLevelReviews,
  confirmApproval,
  confirmDecision,
  fillApproval,
  grantPlatformAdmin,
  lr,
  notificationCopy,
  playedAfterCheckpoint,
  requestRows,
  resolutionNotices,
  submitRequest
} from './level-reviews-fixtures';
import { copies, fill, fixtures, type Actor } from './matches-management-fixtures';
import { confirmGroup, ledger, pastEvent, states } from './player-ratings-fixtures';

// Full request -> Platform Admin decision -> notification -> corrected profile flow, with two
// independent actor contexts. Rating values are only ever changed by production seams (submit,
// resolve, result finalizer); no test writes a rating, a role string or a decision directly.

type Fixtures = Awaited<ReturnType<typeof fixtures>>;
let f: Fixtures;
let admin: Actor;
let flowOwner: Actor;
let rejectOwner: Actor;
let opponents: [Actor, Actor, Actor];

test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  // Unique names: the Platform Admin queue is shared with specs running in parallel workers.
  const run = crypto.randomUUID().slice(0, 6);
  f = await fixtures(browser, {
    memberCount: 9,
    memberNames: [`Reviewer ${run}`, `Flow Owner ${run}`]
  });
  const members = f.members;
  admin = members[0]!;
  flowOwner = members[1]!;
  rejectOwner = members[2]!;
  opponents = [members[6]!, members[7]!, members[8]!];
  await grantPlatformAdmin(admin.id);
});
test.afterAll(async () => {
  test.setTimeout(180_000);
  await cleanupLevelReviews(f?.members.map((member) => member.id) ?? []);
  await f?.cleanup();
});
test.beforeEach(() => test.setTimeout(240_000));

const open = async (page: Page, path: string) => {
  await page.goto(path);
  await waitForHydratedPage(page);
};

const quartet = (owner: Actor): [string, string, string, string] => [
  owner.id,
  opponents[0].id,
  opponents[1].id,
  opponents[2].id
];

async function openNotice(page: Page, noticeId: string) {
  await open(page, '/notifications/' + noticeId);
}

test('request, admin decision, player notification and corrected profile, then the next game starts corrected', async () => {
  const ownerPage = await f.page(flowOwner);
  await open(ownerPage, '/level-reviews/new');
  await ownerPage.getByRole('radio', { name: lr.request.modeRange }).check();
  await ownerPage.getByRole('textbox', { name: lr.request.levelMin }).fill('4');
  await ownerPage.getByRole('textbox', { name: lr.request.levelMax }).fill('4.2');
  await ownerPage
    .getByRole('textbox', { name: lr.request.reasonLabel })
    .fill('I keep beating players rated well above me.');
  await ownerPage.getByRole('button', { name: lr.request.evidenceShow }).click();
  await ownerPage
    .getByRole('textbox', { name: lr.request.evidenceLabel })
    .fill('https://example.com/tournament-results');
  await ownerPage.getByRole('button', { name: lr.request.submit }).click();
  await expect(ownerPage).toHaveURL(/\/level-reviews\/[0-9a-f-]{36}$/);
  await waitForHydratedPage(ownerPage);
  await expect(ownerPage.getByRole('heading', { level: 2, name: lr.status.pending })).toBeVisible();
  const [request] = await requestRows(flowOwner.id);
  expect(request).toMatchObject({
    status: 'pending',
    requested_min_level: 4,
    requested_max_level: 4.2
  });
  expect(await resolutionNotices(flowOwner.id, request!.id)).toEqual([]);

  // Platform Admin context: queue -> detail -> fresh preview -> approve.
  const adminPage = await f.page(admin);
  await open(adminPage, '/platform-admin/level-reviews');
  await expect(adminPage.getByRole('heading', { name: lr.admin.title })).toBeVisible();
  await adminPage
    .getByRole('listitem')
    .filter({ hasText: flowOwner.name })
    .first()
    .getByRole('link', { name: lr.admin.review })
    .click();
  await expect(adminPage).toHaveURL(new RegExp(request!.id + '$'));
  await expect(adminPage.getByRole('heading', { name: lr.adminDecision.preview })).toBeVisible();
  await expect(adminPage.getByText(/Internal μ/)).toContainText('3.20');
  await expect(adminPage.getByRole('radio', { name: lr.adminDecision.preserve })).toBeChecked();
  await fillApproval(adminPage, '4.1', 'Tournament results support a 4.10 level.');
  await confirmApproval(adminPage);
  await expect(
    adminPage.getByRole('status').filter({ hasText: lr.adminDecision.resolved })
  ).toBeVisible();
  expect(await adjustmentCount(flowOwner.id)).toBe(1);

  // Exactly one unread in-app notice, produced by the resolving transaction.
  const notices = await resolutionNotices(flowOwner.id, request!.id);
  expect(notices).toEqual([{ id: expect.any(String), kind: 'level_review_approved', read: false }]);

  await open(ownerPage, '/notifications');
  const entry = ownerPage
    .getByRole('listitem')
    .filter({ hasText: notificationCopy.kinds.level_review_approved });
  await expect(entry).toHaveCount(1);
  await entry.getByRole('link', { name: notificationCopy.view }).click();
  await waitForHydratedPage(ownerPage);
  await expect(
    ownerPage.getByRole('heading', { level: 1, name: notificationCopy.kinds.level_review_approved })
  ).toBeVisible();
  await expect(
    ownerPage.getByText(fill(notificationCopy.levelReview.approvedBody, { level: '4.10' }))
  ).toBeVisible();
  await expect(ownerPage.getByText('Tournament results support a 4.10 level.')).toBeVisible();
  await expect
    .poll(async () => (await resolutionNotices(flowOwner.id, request!.id))[0]?.read)
    .toBe(true);
  await ownerPage.getByRole('link', { name: notificationCopy.levelReview.open }).click();
  await expect(ownerPage).toHaveURL(new RegExp(`/level-reviews/${request!.id}$`));
  await waitForHydratedPage(ownerPage);
  await expect(
    ownerPage.getByRole('heading', { level: 2, name: lr.status.approved })
  ).toBeVisible();

  // Read state sticks in the feed: no unread marker / mark-read action remains.
  await open(ownerPage, '/notifications');
  await expect(
    ownerPage
      .getByRole('listitem')
      .filter({ hasText: notificationCopy.kinds.level_review_approved })
      .getByRole('button', { name: notificationCopy.markRead })
  ).toHaveCount(0);

  // Profile timeline carries the correction as a non-game item.
  await open(ownerPage, '/me');
  const adjustment = ownerPage
    .getByRole('listitem')
    .filter({ hasText: copies.en.rating.history.adjustmentTitle });
  await expect(adjustment).toContainText('Level 3.20 to 4.10');

  // A later competitive confirmation starts from the corrected level.
  const eventId = await pastEvent(f);
  await confirmGroup({
    eventId,
    players: quartet(flowOwner),
    playedAt: await playedAfterCheckpoint(),
    submittedBy: f.creator.id
  });
  const [game] = await ledger(flowOwner.id);
  expect(game?.before).toBe(4.1);
});

test('a rejection notifies the player with the visible note and leaves the rating unchanged', async () => {
  const id = await submitRequest(rejectOwner, { min: 5, max: 5 });
  const before = await states([rejectOwner.id]);
  const adminPage = await f.page(admin);
  await open(adminPage, '/platform-admin/level-reviews/' + id);
  await adminPage
    .getByRole('textbox', { name: lr.adminDecision.note })
    .fill('Please play more rated games first.');
  await adminPage.getByRole('button', { name: lr.adminDecision.reject, exact: true }).click();
  await confirmDecision(adminPage);
  await expect(
    adminPage.getByRole('status').filter({ hasText: lr.adminDecision.resolved })
  ).toBeVisible();

  const [notice] = await resolutionNotices(rejectOwner.id, id);
  expect(notice).toMatchObject({ kind: 'level_review_rejected', read: false });
  const ownerPage = await f.page(rejectOwner);
  await openNotice(ownerPage, notice!.id);
  await expect(
    ownerPage.getByRole('heading', { level: 1, name: notificationCopy.kinds.level_review_rejected })
  ).toBeVisible();
  await expect(ownerPage.getByText(notificationCopy.levelReview.rejectedBody)).toBeVisible();
  await expect(ownerPage.getByText('Please play more rated games first.')).toBeVisible();
  await expect(ownerPage.getByText(/Your level is now/)).toHaveCount(0);
  expect(await states([rejectOwner.id])).toEqual(before);
  expect(await adjustmentCount(rejectOwner.id)).toBe(0);
  expect((await requestRows(rejectOwner.id))[0]).toMatchObject({
    status: 'rejected',
    decision_note: 'Please play more rated games first.'
  });
});
