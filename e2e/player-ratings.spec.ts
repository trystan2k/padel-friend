import { expect, test, type Locator, type Page } from '@playwright/test';
import { parseResultProposals } from '../src/features/matches/match-result-model';
import { waitForHydratedPage } from './auth-helpers';
import { acquireRatingSuite, releaseRatingSuite } from './rating-suite-lock';
import { eventCount, ledger, removeProvisionalEvidence, states } from './player-ratings-fixtures';
import {
  copies,
  enterScore,
  send,
  fill,
  openRecord,
  resultFixtures,
  review,
  reviewAction,
  sql,
  type Actor,
  type Locale
} from './matches-results-fixtures';

type Fixtures = Awaited<ReturnType<typeof resultFixtures>>;
let f: Fixtures;
const provisionalEmails: string[] = [];
const rating = copies.en.rating;
// enterScore() plays the UI-submitted group at this instant.
const PLAYED_AT = '2026-10-23T18:30:00Z';
const r = copies.en.matches.results;

test.describe.configure({ mode: 'serial' });
test.use({ serviceWorkers: 'block' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(1_500_000);
  await acquireRatingSuite();
  f = await resultFixtures(browser, { memberCount: 10 });
});
test.afterAll(async () => {
  test.setTimeout(180_000);
  // Events and the rating evidence of every player go in one transaction; only then the leftovers.
  await f?.cleanup();
  await removeProvisionalEvidence(provisionalEmails);
  for (const email of provisionalEmails)
    await sql(`do $$ begin
      delete from public.match_player_add_recipient_sends where operation_id in (select id from public.match_player_add_operations where actor_id='${f.creator.id}');
      delete from public.match_player_add_throttle_hits where actor_id='${f.creator.id}';
      delete from public.match_player_add_actor_windows where actor_id='${f.creator.id}';
      delete from public.match_player_add_operations where actor_id='${f.creator.id}';
      alter table public.player_profiles disable trigger player_profile_provenance_guard;
      delete from public.player_profiles where user_id in (select id from auth.users where email='${email}');
      alter table public.player_profiles enable trigger player_profile_provenance_guard;
      alter table public.community_members disable trigger community_member_guard;
      delete from public.community_members where user_id in (select id from auth.users where email='${email}');
      alter table public.community_members enable trigger community_member_guard;
    end $$;`);
  for (const email of provisionalEmails)
    await sql(`do $$ begin delete from auth.users where email='${email}'; end $$;`);
});
// Declared after the cleanup hook so the suite lock is released last.
test.afterAll(releaseRatingSuite);
test.beforeEach(() => test.setTimeout(180_000));
// Every f.page() opens a signed-in context that the shared fixture keeps until suite cleanup.
// Release each test's browsers right away (actors and community stay): the serial suite otherwise
// holds 20+ live renderers beside the CI workers, starving later tests of CPU and memory.
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

// --- helpers -----------------------------------------------------------------------------

const level = (value: number, locale: Locale = 'en') =>
  new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    value
  );
const signed = (value: number, locale: Locale = 'en') =>
  new Intl.NumberFormat(locale, {
    signDisplay: 'exceptZero',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
const percent = (value: number, locale: Locale = 'en') =>
  new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(value / 100);
const day = (instant: string, locale: Locale = 'en') =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(instant)
  );

const ids = (...actors: Actor[]) => actors.map((actor) => actor.id);

/** Captures every rating response body so privacy can be asserted on the wire. */
function watchRatingResponses(page: Page) {
  const bodies: string[] = [];
  page.on('response', (response) => {
    if (/_serverFn|rating/i.test(response.url()))
      void response
        .text()
        .then((text) => {
          // Only rating DTOs: other server functions have their own (older) contracts.
          if (/display_level|calculation_revision|game_group_id/.test(text)) bodies.push(text);
        })
        .catch(() => undefined);
  });
  return bodies;
}

function assertNoPrivateFields(texts: readonly string[], forbidden: readonly string[]) {
  for (const text of texts) {
    for (const value of forbidden) expect(text).not.toContain(value);
    expect(text).not.toMatch(/invited_by|inviter|added_by|claim_proof|reason_note|"email"/);
  }
}

/**
 * Raw server-rendered HTML (including the dehydrated loader payload) fetched with the page's
 * session, so privacy is asserted on what the server sent before any hydration runs.
 */
async function ssrHtml(page: Page, path = '/me') {
  const response = await page.context().request.get(path);
  expect(response.status(), `${path} SSR status`).toBe(200);
  const html = await response.text();
  expect(html, 'SSR returned the app document').toContain('<html');
  return html;
}

async function journey(page: Page, locale: Locale = 'en') {
  const region = page.getByRole('region', { name: copies[locale].rating.journey.title });
  await expect(region).toBeVisible();
  return region;
}

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow, 'horizontal overflow').toBeLessThanOrEqual(0);
}

async function touchTargets(root: Locator) {
  const sizes = await root.locator('button, a').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { text: node.textContent?.trim(), width: rect.width, height: rect.height };
    })
  );
  for (const size of sizes) {
    expect.soft(size.height, `${size.text} height`).toBeGreaterThanOrEqual(44);
    expect.soft(size.width, `${size.text} width`).toBeGreaterThanOrEqual(44);
  }
}

/**
 * Opens the stored-values explanation. The dialog is bound to the GLOBAL committed rating
 * projection revision (control row), so any confirmation or level-review decision committed by
 * a concurrent worker between page load and open legitimately yields the product's stale alert
 * instead of numbers (the deterministic stale path is covered by the dedicated "stale
 * explanation" test below). Recover through the product's own Reload action, then reopen
 * against the refreshed revision; bounded, no sleeps.
 */
async function openExplanation(page: Page, trigger: Locator, locale: Locale) {
  const copy = copies[locale].rating;
  const dialog = page.getByRole('dialog', { name: copy.explanation.title });
  for (let attempt = 0; attempt < 5; attempt++) {
    await trigger.focus();
    await trigger.press('Enter');
    await expect(dialog).toBeVisible();
    const stale = dialog.getByRole('alert').filter({ hasText: copy.errors.stale_revision });
    await expect(stale.or(dialog.getByRole('listitem').first())).toBeVisible();
    if (!(await stale.isVisible())) {
      await expect(dialog.getByText(copy.explanation.loading)).toHaveCount(0);
      return dialog;
    }
    await dialog.getByRole('button', { name: copy.errors.reload }).click();
    await expect(dialog).toBeHidden();
  }
  throw new Error('Rating explanation stayed stale after 5 reloads');
}

async function closeWithKeyboard(page: Page, dialog: Locator, trigger: Locator) {
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
}

async function teamsOf(proposalEventId: string) {
  const proposals = await f.rpc(f.creator, 'get_match_event_result_proposals', {
    p_match_event_id: proposalEventId
  });
  const parsed = parseResultProposals(proposals);
  const first = parsed?.[0];
  if (!first) throw new Error('Expected a proposal');
  return {
    team_a: first.teams.team_a.map((p) => p.user_id),
    team_b: first.teams.team_b.map((p) => p.user_id)
  };
}

function actorFor(userId: string): Actor {
  const actor = [f.creator, ...f.members, f.guest].find((candidate) => candidate.id === userId);
  if (!actor) throw new Error(`No fixture actor ${userId}`);
  return actor;
}

// --- AC1/AC4/AC6: real manual confirmation through the UI --------------------------------

test('manual confirmation changes the level; Me, history and explanation show the stored numbers', async ({
  browserName,
  request
}) => {
  expect(browserName).toBe('chromium');
  const players = [f.creator, f.members[0]!, f.members[1]!, f.members[2]!];
  const before = await states(ids(...players));
  expect(before).toHaveLength(4);
  const eventId = await f.completedEvent('competitive', 4);

  const submitter = await f.page(f.creator);
  await openRecord(submitter, eventId);
  await enterScore(submitter, [
    [6, 4, true],
    [6, 3, true]
  ]);
  await review(submitter);
  await send(submitter);

  const teams = await teamsOf(eventId);
  const mine = teams.team_a.includes(f.creator.id) ? 'team_a' : 'team_b';
  const opposing = actorFor(teams[mine === 'team_a' ? 'team_b' : 'team_a'][0]!);
  expect(await eventCount(ids(...players))).toBe(0);

  const reviewer = await f.page(opposing);
  const privacy = watchRatingResponses(reviewer);
  await f.open(reviewer, eventId);
  const card = reviewer.getByRole('article', { name: fill(r.group, { number: 1 }), exact: true });
  await reviewAction(card, r.check.approve).click();
  await expect(card).toHaveAttribute('data-result-status', 'confirmed');
  await expect(reviewer.getByText(r.approved.youApproved, { exact: true })).toBeVisible();
  await reviewer.getByRole('button', { name: r.approved.done, exact: true }).click();

  // Result-detail entry point: per-player changes for the four who played.
  const changes = reviewer.getByRole('heading', { name: rating.changes.title });
  await expect(changes).toBeVisible();
  const section = changes.locator('xpath=..');
  await expect(section.getByRole('listitem')).toHaveCount(4);
  const ownEntry = section.getByRole('button', {
    name: fill(rating.changes.explainLabel, { name: opposing.name, number: 1 })
  });
  const detailDialog = await openExplanation(reviewer, ownEntry, 'en');
  await expect(detailDialog.getByRole('listitem').filter({ hasText: opposing.name })).toBeVisible();
  await closeWithKeyboard(reviewer, detailDialog, ownEntry);
  assertNoPrivateFields(privacy, [f.creator.email, opposing.email]);

  // One logical event per played participant, stored once.
  expect(await eventCount(ids(...players))).toBe(4);
  const mineLedger = await ledger(f.creator.id);
  expect(mineLedger).toHaveLength(1);
  const event = mineLedger[0]!;
  expect(event.calculations).toBe(1);
  expect(event.after).not.toBe(event.before); // first ratable group moves the level
  expect(event.after).toBeCloseTo(event.before + event.delta, 2);

  // Dashboard: summary, chart text equivalent, history row, explanation with stored values.
  const page = await f.page(f.creator, 'en', 390, 'light', 844);
  const wire = watchRatingResponses(page);
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.goto('/me');
  await waitForHydratedPage(page);
  await expect(page.getByText(level(event.after), { exact: true }).first()).toBeVisible();

  // SSR: the owner's HTML already carries the stored rating (so this inspects real server
  // output, not the hydrated DOM) and none of the other players' or adder/claim private data.
  const html = await ssrHtml(page);
  expect(html).toContain(rating.journey.title);
  expect(html).toContain(level(event.after));
  assertNoPrivateFields(
    [html],
    [opposing.email, f.members[0]!.email, f.members[1]!.email, f.members[2]!.email]
  );
  // The assertion is live: a leaked marker or address in the same HTML would fail it.
  expect(() => assertNoPrivateFields([`${html}"invited_by":"x"`], [])).toThrow();
  expect(() => assertNoPrivateFields([html], [f.creator.name])).toThrow();
  // Anonymous access to the protected route never serves rating data (redirected, not rendered).
  const anonymousResponse = await request.get('/me');
  const anonymousHtml = await anonymousResponse.text();
  expect(anonymousHtml).not.toMatch(/display_level|calculation_revision|game_group_id/);
  expect(anonymousHtml).not.toContain(rating.journey.title);
  expect(anonymousHtml).not.toContain(level(event.after));
  expect(anonymousHtml).not.toContain(f.creator.email);

  const region = await journey(page);
  await expect(
    region.getByText(
      fill(rating.progress.summary_one, {
        count: 1,
        from: day(PLAYED_AT),
        to: day(PLAYED_AT),
        start: level(event.before),
        end: level(event.after)
      })
    )
  ).toBeVisible();
  await region.getByRole('button', { name: rating.progress.showTable }).click();
  const table = region.getByRole('table', { name: rating.progress.tableCaption });
  await expect(table.getByRole('row')).toHaveCount(3); // header + baseline + one game
  await expect(table.getByRole('row').nth(2)).toContainText(level(event.after));

  const rows = region
    .getByRole('listitem')
    .filter({ hasText: fill(rating.history.groupTitle, { number: 1 }) });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(signed(event.delta));
  await expect(rows.first()).toContainText(
    fill(rating.history.levelChange, { before: level(event.before), after: level(event.after) })
  );
  await expect(
    region.getByText(fill(rating.history.showing_one, { shown: 1, count: 1 }))
  ).toBeVisible();

  const trigger = rows.first().getByRole('button');
  const dialog = await openExplanation(page, trigger, 'en');
  const own = dialog.getByRole('listitem').filter({ hasText: f.creator.name }).first();
  await expect(own).toContainText(
    fill(rating.explanation.transition, { before: level(event.before), after: level(event.after) })
  );
  await expect(own).toContainText(signed(event.delta));
  await expect(own).toContainText(
    new Intl.NumberFormat('en', { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(
      Number(event.explanation['own_team_strength'])
    )
  );
  await expect(dialog.getByText(rating.explanation.expectedHint)).toBeVisible();
  await closeWithKeyboard(page, dialog, trigger);

  // Mobile geometry + touch targets, then a refresh adds nothing.
  await noOverflow(page);
  await touchTargets(region);
  await page.reload();
  await waitForHydratedPage(page);
  await expect(rows).toHaveCount(1);
  expect(await eventCount(ids(...players))).toBe(4);
  assertNoPrivateFields(wire, [opposing.email, f.members[3]!.email]);
  expect(consoleErrors.filter((text) => /hydrat/i.test(text))).toEqual([]);

  // Same stored explanation in every locale: formatting, copy and focus handling.
  for (const locale of ['pt-BR', 'es'] as const) {
    const localized = await f.page(f.creator, locale, 390, 'dark', 844);
    const errors: string[] = [];
    localized.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await localized.goto('/me');
    await waitForHydratedPage(localized);
    await expect(localized.locator('html')).toHaveAttribute('lang', locale);
    const copy = copies[locale].rating;
    const localRegion = await journey(localized, locale);
    const row = localRegion.getByRole('listitem').filter({ hasText: signed(event.delta, locale) });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(
      fill(copy.history.levelChange, {
        before: level(event.before, locale),
        after: level(event.after, locale)
      })
    );
    await expect(row).toContainText(
      fill(copy.history.reliabilityChange, {
        before: percent(event.before_reliability, locale),
        after: percent(event.after_reliability, locale)
      })
    );
    const localTrigger = row.getByRole('button');
    const localDialog = await openExplanation(localized, localTrigger, locale);
    await expect(localDialog.getByText(copy.explanation.expectedHint)).toBeVisible();
    await closeWithKeyboard(localized, localDialog, localTrigger);
    await noOverflow(localized);
    expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);
  }
});
