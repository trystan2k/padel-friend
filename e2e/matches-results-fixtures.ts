import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import {
  fixtures,
  copies,
  fill,
  sql,
  sqlWithFixtureTriggersDisabled
} from './matches-management-fixtures';
import { waitForHydratedPage } from './auth-helpers';

export { copies, fill, sql, sqlWithFixtureTriggersDisabled };
export type { Actor } from './matches-management-fixtures';
export type Locale = keyof typeof copies;

export async function resultFixtures(browser: Browser, options?: Parameters<typeof fixtures>[1]) {
  const f = await fixtures(browser, options);
  return {
    ...f,
    async completedEvent(type: 'competitive' | 'friendly' = 'competitive', players = 8) {
      const id = await f.event(players);
      await f.cutoff(id);
      await sqlWithFixtureTriggersDisabled(
        ['matchEventImmutable'],
        [
          `update public.match_events
            set starts_at='2026-10-01T22:00:00Z',
                registration_cutoff_at='2026-10-01T20:00:00Z',
                event_type='${type}'
          where id='${id}'`
        ]
      );
      return id;
    },
    async expireProposal(proposalId: string) {
      await sqlWithFixtureTriggersDisabled(
        ['resultProposalVersionImmutable', 'resultProposalTransitionGuard'],
        [
          `update public.match_event_result_proposal_versions
              set submitted_at=transaction_timestamp()-interval '49 hours',
                  review_deadline_at=transaction_timestamp()-interval '1 hour'
            where proposal_id='${proposalId}'
              and version=(select active_version from public.match_event_result_proposals
                where id='${proposalId}')`,
          `update public.match_event_result_proposals
              set submitted_at=transaction_timestamp()-interval '49 hours',
                  review_deadline_at=transaction_timestamp()-interval '1 hour'
            where id='${proposalId}'`,
          'set constraints all immediate'
        ]
      );
    },
    async cleanup() {
      await f.cleanup();
    }
  };
}

/**
 * A result-review action (Approve / Reject). The single-result detail hosts them in its sticky action
 * bar (sLXK7); multi-group cards keep them inline (GMcbD). Exactly one of the two exists per page.
 */
export function reviewAction(card: Locator, name: string) {
  const option = { name, exact: true } as const;
  return card
    .getByRole('button', option)
    .or(card.page().locator('[data-match-action-bar]').getByRole('button', option));
}

export async function openRecord(page: Page, id: string) {
  await page.goto(`/matches/${id}/record`);
  await waitForHydratedPage(page);
}

export async function correctTeams(page: Page, locale: Locale = 'en') {
  const r = copies[locale].matches.results;
  await page.getByRole('button', { name: r.changeTeams, exact: true }).click();
  const slots = page.locator('[data-result-section="teams"] select');
  await expect(slots).toHaveCount(4);
  const ids = await slots
    .first()
    .locator('option')
    .evaluateAll((options) =>
      options.map((option) => {
        if (!(option instanceof HTMLOptionElement)) throw new Error('Expected option');
        return option.value;
      })
    );
  await slots.nth(1).selectOption(ids[2]!);
  const actual = await slots.evaluateAll((selects) =>
    selects.map((select) => {
      if (!(select instanceof HTMLSelectElement)) throw new Error('Expected select');
      return select.value;
    })
  );
  expect(actual).toEqual([ids[0], ids[2], ids[1], ids[3]]);
  return { team_a: actual.slice(0, 2), team_b: actual.slice(2) };
}

/** From the players step: the games of each set as team A, team B, and whether it was finished. */
export async function enterScore(
  page: Page,
  scores: [number, number, boolean][] = [
    [6, 4, true],
    [4, 6, true],
    [2, 1, false]
  ],
  locale: Locale = 'en'
) {
  const r = copies[locale].matches.results;
  // The viewer's pair is the first column, whichever team it is.
  const swapped =
    (await page
      .locator('[data-result-section="teams"] > div')
      .nth(1)
      .getByText(r.you, { exact: true })
      .count()) > 0;
  await page.getByRole('button', { name: r.entry.continue, exact: true }).click();
  for (const [index, [a, b, complete]] of scores.entries()) {
    if (index === 2)
      await page.getByRole('switch', { name: r.entry.thirdSetQuestion, exact: true }).click();
    const row = page.getByRole('group', {
      name: fill(r.setNumber, { number: index + 1 }),
      exact: true
    });
    const fields = row.getByRole('textbox');
    await fields.nth(0).fill(String(swapped ? b : a));
    await fields.nth(1).fill(String(swapped ? a : b));
    await fields.nth(1).blur();
    if (!complete) await row.getByRole('button', { name: r.entry.weStopped, exact: true }).click();
  }
}

export async function review(page: Page, locale: Locale = 'en') {
  const r = copies[locale].matches.results;
  await page.getByRole('button', { name: r.entry.reviewResult, exact: true }).click();
  await expect(
    page.getByRole('heading', { name: r.entry.reviewHeading, exact: true })
  ).toBeVisible();
  await page.getByRole('button', { name: r.entry.playedMissing }).click();
  const sheet = page.getByRole('dialog', { name: r.entry.timeCourtTitle });
  await sheet
    .getByLabel(fill(r.playedAt, { timezone: 'UTC' }), { exact: true })
    .fill('2026-10-23T18:30');
  await sheet.getByLabel(r.court, { exact: true }).fill('Court 2');
  await sheet.getByRole('button', { name: r.entry.save, exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** Sends the reviewed result and waits for the match page that shows it. */
export async function send(page: Page, locale: Locale = 'en', timeout?: number) {
  const r = copies[locale].matches.results;
  await page.getByRole('button', { name: r.entry.send, exact: true }).click();
  await expect(page).not.toHaveURL(/\/record/, { timeout });
  await expect(page.locator('[data-result-status="pending"]').first()).toBeVisible({ timeout });
}

export async function officialSnapshot(community: string) {
  // Entire rows, not only rating values: catches reliability/statistics side effects.
  return sql(`select * from (select 'profiles' as kind, to_jsonb(p) as facts from public.player_profiles p where p.user_id in (select user_id from public.community_members where community_id='${community}')
    union all select 'ratings', to_jsonb(r) from public.global_player_ratings r where r.user_id in (select user_id from public.community_members where community_id='${community}')) snapshots order by kind, facts::text`);
}
