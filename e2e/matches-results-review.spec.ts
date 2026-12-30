import { expect, test, type Page } from '@playwright/test';
import type { ResultProposal } from '../src/features/matches/match-result-model';
import { waitForHydratedPage } from './auth-helpers';
import {
  copies,
  enterScore,
  fill,
  openRecord,
  resultFixtures,
  review,
  send,
  reviewAction,
  sql,
  type Actor
} from './matches-results-fixtures';

type Fixtures = Awaited<ReturnType<typeof resultFixtures>>;
const r = copies.en.matches.results;
let f: Fixtures;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  f = await resultFixtures(browser, { memberCount: 15 });
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  await f?.cleanup();
});

test.beforeEach(() => test.setTimeout(180_000));

async function submitProposal(fixtures: Fixtures, eventId: string, actor: Actor, groupNumber = 1) {
  const page = await fixtures.page(actor);
  await openRecord(page, eventId);
  if (groupNumber > 1)
    await page
      .getByRole('combobox', { name: r.groupLabel, exact: true })
      .selectOption(String(groupNumber));
  await enterScore(page);
  await review(page);
  await send(page);
  const proposals = await fixtures.rpc(fixtures.creator, 'get_match_event_result_proposals', {
    p_match_event_id: eventId
  });
  if (!Array.isArray(proposals)) throw new Error('Expected proposal rows after submission');
  expect(
    proposals.find(
      (row) =>
        typeof row === 'object' &&
        row !== null &&
        'group_number' in row &&
        row.group_number === groupNumber
    )
  ).toMatchObject({ status: 'pending' });
  return page;
}

async function proposalFor(fixtures: Fixtures, eventId: string, groupNumber = 1) {
  const value = await fixtures.rpc(fixtures.creator, 'get_match_event_result_proposals', {
    p_match_event_id: eventId
  });
  if (!Array.isArray(value)) throw new Error('Expected proposal rows');
  const proposal = value.find(
    (row): row is ResultProposal =>
      typeof row === 'object' &&
      row !== null &&
      'group_number' in row &&
      row.group_number === groupNumber
  );
  if (!proposal) throw new Error(`Missing proposal for group ${groupNumber}`);
  return proposal;
}

async function resultNotificationFor(
  actor: Actor,
  eventId: string,
  kind: string,
  proposalId?: string,
  version?: number
) {
  let query = actor.client
    .from('notifications')
    .select('id,kind,event_key,target_type,target_id,read_at')
    .eq('category', 'results')
    .eq('target_id', eventId)
    .eq('kind', kind)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
  if (proposalId && version !== undefined)
    query = query.eq('event_key', `result.submitted:${proposalId}:v${version}`);
  const result = await query.limit(1).maybeSingle();
  if (result.error || !result.data)
    throw result.error ?? new Error(`Missing ${kind} result notification for ${actor.id}`);
  return result.data;
}

function actorFor(userId: string): Actor {
  const actor = [f.creator, ...f.members, f.guest].find((candidate) => candidate.id === userId);
  if (!actor) throw new Error(`No fixture actor for ${userId}`);
  return actor;
}

function teamReviewer(proposal: ResultProposal, submitter: Actor, side: 'team_a' | 'team_b') {
  const player = proposal.teams[side].find((candidate) => candidate.user_id !== submitter.id);
  if (!player) throw new Error(`No eligible player on ${side}`);
  return actorFor(player.user_id);
}

async function reviewFromMatch(
  fixtures: Fixtures,
  eventId: string,
  actor: Actor,
  action: 'approve' | 'reject',
  groupNumber = 1
) {
  const page = await fixtures.page(actor);
  await fixtures.open(page, eventId);
  const card = page.getByRole('article', {
    name: fill(r.group, { number: groupNumber }),
    exact: true
  });
  await expect(card).toBeVisible();
  await reviewAction(card, action === 'approve' ? r.check.approve : r.check.wrong).click();
  return { page, card };
}

async function rejectWithReason(page: Page, reason = r.dispute.options.scoreIncorrect) {
  const dialog = page.getByRole('dialog', { name: r.dispute.title, exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(r.dispute.pauses, { exact: true })).toBeVisible();
  await dialog.getByRole('radio', { name: reason, exact: true }).click();
  await dialog.getByRole('button', { name: r.dispute.send, exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('heading', { level: 1, name: r.dispute.sentHeading, exact: true })
  ).toBeFocused();
}

async function makeAdmin(fixtures: Fixtures, actor: Actor) {
  await sql(`update public.community_members set role='admin'
    where community_id='${fixtures.community}' and user_id='${actor.id}'`);
}

test('opposing team approval confirms submitted group', async ({ browserName }) => {
  expect(browserName).toBe('chromium');
  const eventId = await f.completedEvent('competitive', 4);
  await submitProposal(f, eventId, f.creator);
  const proposal = await proposalFor(f, eventId);
  const submitterSide = proposal.teams.team_a.some((player) => player.user_id === f.creator.id)
    ? 'team_a'
    : 'team_b';
  const oppositeSide = submitterSide === 'team_a' ? 'team_b' : 'team_a';
  const reviewer = teamReviewer(proposal, f.creator, oppositeSide);
  const { page, card } = await reviewFromMatch(f, eventId, reviewer, 'approve');

  await expect(card).toHaveAttribute('data-result-status', 'confirmed');
  await expect(
    page.getByRole('heading', { level: 1, name: r.approved.confirmedHeading, exact: true })
  ).toBeFocused();
  await expect(card.getByText(r.approved.youApproved, { exact: true })).toBeVisible();
  const proposals = await proposalFor(f, eventId);
  expect(proposals.status).toBe('confirmed');
  // Done leaves for the normal confirmed page.
  await page.getByRole('button', { name: r.approved.done, exact: true }).click();
  await expect(card.getByText(r.confirmation.manual, { exact: true })).toBeVisible();
  expect(proposals.received_team_coverage_count).toBe(1);
  expect(
    await sql(`select source from public.match_event_result_confirmations
      where proposal_id='${proposal.proposal_id}'`)
  ).toEqual([{ source: 'MANUAL' }]);
  await expect(page.getByRole('region', { name: r.resolution.title })).toContainText(
    fill(r.resolution.progress, { confirmed: 1, expected: 1 })
  );
});

test('result alerts lead through review, correction, fresh deadline and scheduled confirmation', async () => {
  test.setTimeout(240_000);
  const eventId = await f.completedEvent('competitive', 4);
  const nonplayingAdmin = f.members[9]!;
  await makeAdmin(f, nonplayingAdmin);
  const submitPage = await submitProposal(f, eventId, nonplayingAdmin);
  await submitPage.context().close();

  const versionOne = await proposalFor(f, eventId);
  const reviewerA = teamReviewer(versionOne, nonplayingAdmin, 'team_a');
  const reviewerB = teamReviewer(versionOne, nonplayingAdmin, 'team_b');
  const initialNotice = await resultNotificationFor(
    reviewerA,
    eventId,
    'result_review_needed',
    versionOne.proposal_id,
    1
  );
  expect(initialNotice).toMatchObject({
    target_type: 'result_available',
    target_id: eventId,
    event_key: `result.submitted:${versionOne.proposal_id}:v1`
  });

  const pt = copies['pt-BR'];
  const reviewerPage = await f.page(reviewerA, 'pt-BR', 320, 'light');
  await reviewerPage.goto('/notifications');
  await waitForHydratedPage(reviewerPage);
  const activeV1Href = `/matches/${eventId}?result_group=1&result_proposal=${versionOne.proposal_id}&result_version=1#result-group-1`;
  const reviewerNotice = reviewerPage.locator('main li').filter({
    has: reviewerPage.locator(`a[href="${activeV1Href}"]`)
  });
  await expect(reviewerNotice).toHaveCount(1);
  // The pending result waits in "Needs you" with its own button.
  await reviewerNotice
    .getByRole('link', { name: pt.notifications.actions.reviewResult, exact: true })
    .click();
  await expect(reviewerPage).toHaveURL(
    new RegExp(`/matches/${eventId}\\?result_group=1&result_proposal=${versionOne.proposal_id}`)
  );
  await expect(reviewerPage).toHaveURL(/result_version=1#result-group-1$/);
  await waitForHydratedPage(reviewerPage);
  const firstCard = reviewerPage.locator('article[data-result-status="pending"]');
  await expect(reviewerPage.getByText(pt.matches.results.answer.eachPair)).toBeVisible();
  await reviewAction(firstCard, pt.matches.results.check.approve).click();
  await expect(
    reviewerPage.getByRole('heading', { name: pt.matches.results.approved.pendingHeading })
  ).toBeVisible();
  await expect(firstCard).toHaveAttribute('data-result-status', 'pending');
  await reviewerPage.context().close();
  expect((await proposalFor(f, eventId)).received_team_coverage_count).toBe(1);

  const rejectionPage = await f.page(reviewerB, 'en', 390, 'dark');
  await rejectionPage.goto('/notifications');
  await waitForHydratedPage(rejectionPage);
  const secondNotice = rejectionPage.locator('main li').filter({
    has: rejectionPage.locator(`a[href="${activeV1Href}"]`)
  });
  await expect(secondNotice).toHaveCount(1);
  await secondNotice
    .getByRole('link', { name: copies.en.notifications.actions.reviewResult, exact: true })
    .click();
  await expect(rejectionPage).toHaveURL(/result_version=1#result-group-1$/);
  await waitForHydratedPage(rejectionPage);
  const rejectionCard = rejectionPage.locator('article[data-result-status="pending"]');
  await reviewAction(rejectionCard, r.check.wrong).click();
  await rejectWithReason(rejectionPage);
  await expect(rejectionPage.locator('article[data-result-status="disputed"]')).toBeVisible();
  await rejectionPage.context().close();

  const disputedNotice = await resultNotificationFor(reviewerB, eventId, 'result_disputed');
  expect(disputedNotice.event_key).toBe(`result.disputed:${versionOne.proposal_id}:v1`);
  const disputedAlerts = await sql(`select recipient_user_id::text as recipient_id,kind
    from public.notifications where category='results' and target_id='${eventId}'
      and event_key='result.disputed:${versionOne.proposal_id}:v1'`);
  const expectedDisputeRecipients = [
    ...new Set([
      ...versionOne.teams.team_a.map((player) => player.user_id),
      ...versionOne.teams.team_b.map((player) => player.user_id),
      f.creator.id,
      nonplayingAdmin.id
    ])
  ].sort();
  expect(disputedAlerts).toHaveLength(expectedDisputeRecipients.length);
  expect(disputedAlerts.map((row) => String(row['recipient_id'])).sort()).toEqual(
    expectedDisputeRecipients
  );
  expect(disputedAlerts.every((row) => row['kind'] === 'result_disputed')).toBe(true);

  // The admin's notice opens the decision page; a player's opens the match.
  const correctionPage = await f.page(nonplayingAdmin);
  await correctionPage.goto('/notifications');
  await waitForHydratedPage(correctionPage);
  await correctionPage
    .locator(`main a[href="/matches/${eventId}/results/${versionOne.proposal_id}/dispute"]`)
    .first()
    .click();
  await expect(
    correctionPage.getByRole('heading', { level: 1, name: r.settle.heading, exact: true })
  ).toBeVisible();
  await waitForHydratedPage(correctionPage);
  await correctionPage.getByRole('link', { name: r.settle.continue, exact: true }).click();
  await waitForHydratedPage(correctionPage);
  // The disputed result opens prefilled with 6–4, 4–6 and a stopped 2–1.
  await correctionPage.getByRole('button', { name: r.entry.continue, exact: true }).click();
  const thirdSet = correctionPage.getByRole('group', {
    name: fill(r.setNumber, { number: 3 }),
    exact: true
  });
  await thirdSet.getByRole('textbox').nth(0).fill('3');
  await thirdSet.getByRole('textbox').nth(1).fill('2');
  await thirdSet.getByRole('textbox').nth(1).blur();
  await thirdSet.getByRole('button', { name: r.entry.weStopped, exact: true }).click();
  await correctionPage.getByRole('button', { name: r.entry.reviewResult, exact: true }).click();
  await correctionPage.getByRole('button', { name: r.entry.sendCorrection, exact: true }).click();
  await expect(correctionPage.locator('article[data-result-status="pending"]')).toBeVisible();
  await correctionPage.context().close();

  const versionTwo = await proposalFor(f, eventId);
  expect(versionTwo.proposal_id).toBe(versionOne.proposal_id);
  expect(versionTwo.version).toBe(2);
  expect(versionTwo.status).toBe('pending');
  expect(versionTwo.received_team_coverage_count).toBe(0);
  expect(Date.parse(versionTwo.review_deadline_at) - Date.parse(versionTwo.submitted_at)).toBe(
    48 * 60 * 60 * 1000
  );
  const correctedNotice = await resultNotificationFor(
    reviewerA,
    eventId,
    'result_review_needed',
    versionOne.proposal_id,
    2
  );
  expect(correctedNotice.event_key).toBe(`result.submitted:${versionOne.proposal_id}:v2`);

  const usedReviewerIds = new Set([reviewerA.id, reviewerB.id]);
  const staleWitnessId = [...versionOne.teams.team_a, ...versionOne.teams.team_b].find(
    (player) => !usedReviewerIds.has(player.user_id)
  )?.user_id;
  if (!staleWitnessId) throw new Error('No result notification witness actor');
  const staleWitness = actorFor(staleWitnessId);
  const staleNotice = await resultNotificationFor(
    staleWitness,
    eventId,
    'result_review_needed',
    versionOne.proposal_id,
    1
  );
  const spanish = copies.es;
  const stalePage = await f.page(staleWitness, 'es', 1280, 'dark', 800);
  await stalePage.goto('/notifications');
  await waitForHydratedPage(stalePage);
  // The replaced version no longer needs an answer: a plain row that still opens its group.
  const staleCard = stalePage.locator('main li').filter({
    has: stalePage.locator(
      `a[href*="result_proposal=${versionOne.proposal_id}&result_version=1#"]`
    ),
    hasText: spanish.notifications.kinds.result_review_needed
  });
  await expect(staleCard).toHaveCount(1);
  const staleLink = staleCard.getByRole('link');
  await expect(staleLink).toHaveAttribute(
    'href',
    `/matches/${eventId}?result_group=1&result_proposal=${versionOne.proposal_id}&result_version=1#result-group-1`
  );
  const staleRead = await staleWitness.client
    .from('notifications')
    .select('read_at')
    .eq('id', staleNotice.id)
    .single();
  expect(staleRead.data?.read_at).toBeNull();
  await staleLink.click();
  await expect
    .poll(async () => {
      const row = await staleWitness.client
        .from('notifications')
        .select('read_at')
        .eq('id', staleNotice.id)
        .single();
      return row.data?.read_at;
    })
    .toBeTruthy();
  await expect(stalePage).toHaveURL(/result_version=1#result-group-1$/);
  await waitForHydratedPage(stalePage);
  const currentCard = stalePage.locator('article[data-result-status="pending"]');
  await expect(currentCard).toContainText(
    fill(spanish.matches.results.versionLabel, { version: 2 })
  );
  await currentCard.getByText(spanish.matches.results.timelineTitle, { exact: true }).click();
  await expect(currentCard).toContainText(
    fill(spanish.matches.results.versionLabel, { version: 1 })
  );
  await stalePage.context().close();

  await f.expireProposal(versionOne.proposal_id);
  await sql('select public.process_due_match_event_results(25) as scheduler_run');
  const confirmationRows = await sql(`select p.status, p.review_deadline_at::text as deadline,
      c.id::text as confirmation_id, c.source, c.effective_at::text as effective_at
    from public.match_event_result_proposals p
    join public.match_event_result_confirmations c on c.proposal_id=p.id
    where p.id='${versionOne.proposal_id}' and p.active_version=2`);
  expect(confirmationRows).toHaveLength(1);
  expect(confirmationRows[0]).toMatchObject({ status: 'confirmed', source: 'AUTO_48H' });
  expect(Date.parse(String(confirmationRows[0]?.['effective_at']))).toBe(
    Date.parse(String(confirmationRows[0]?.['deadline']))
  );
  const confirmationId = String(confirmationRows[0]?.['confirmation_id']);
  const confirmedNotifications = await sql(`select n.recipient_user_id::text as recipient_id,
      n.kind, n.event_key from public.notifications n
    where n.category='results' and n.target_id='${eventId}'
      and n.event_key='result.confirmed:${confirmationId}'`);
  const expectedRecipients = [
    ...new Set([
      ...versionTwo.teams.team_a.map((player) => player.user_id),
      ...versionTwo.teams.team_b.map((player) => player.user_id),
      f.creator.id
    ])
  ].sort();
  expect(confirmedNotifications).toHaveLength(expectedRecipients.length);
  expect(confirmedNotifications.map((row) => String(row['recipient_id'])).sort()).toEqual(
    expectedRecipients
  );
  expect(confirmedNotifications.every((row) => row['kind'] === 'result_confirmed')).toBe(true);
  expect(
    confirmedNotifications.every((row) => row['event_key'] === `result.confirmed:${confirmationId}`)
  ).toBe(true);

  const confirmedPage = await f.page(reviewerA, 'pt-BR', 390, 'light');
  await confirmedPage.goto('/notifications');
  await waitForHydratedPage(confirmedPage);
  const activeV2Href = `/matches/${eventId}?result_group=1&result_proposal=${versionOne.proposal_id}&result_version=2#result-group-1`;
  const confirmedNotice = confirmedPage
    .locator('main li')
    .filter({
      has: confirmedPage.locator(`a[href="${activeV2Href}"]`)
    })
    .filter({ hasText: pt.notifications.kinds.result_confirmed });
  await expect(confirmedNotice).toHaveCount(1);
  await confirmedNotice.getByRole('link').click();
  const confirmedCard = confirmedPage.locator('article[data-result-status="confirmed"]');
  await expect(confirmedCard).toContainText(pt.matches.results.confirmation.auto);
  await expect(confirmedPage).toHaveURL(/result_version=2#result-group-1$/);
  await confirmedPage.context().close();
});
