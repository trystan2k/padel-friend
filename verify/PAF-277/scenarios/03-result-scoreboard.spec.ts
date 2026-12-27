import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, openDetail, rows, visit } from '../helpers';

const confirmed = (page: Page, venue: string) =>
  rows(page)
    .filter({ hasText: venue })
    .filter({ hasText: /match result (is|was) confirmed/ });

/** The sets of each pair, as the scoreboard's table rows read them. */
async function expectScoreboard(
  page: Page,
  pairs: Array<{ players: string[]; games: string[] }>
) {
  const lines = page.getByRole('table', { name: 'Score by set' }).locator('tbody tr');
  await expect(lines).toHaveCount(2);
  for (const [index, { players, games }] of pairs.entries()) {
    const line = lines.nth(index);
    for (const player of players) await expect(line.getByRole('rowheader')).toContainText(player);
    // A starts-with match keeps the hidden "Not finished" and "Not played" wording checkable.
    await expect(line.getByRole('cell')).toHaveText(games.map((value) => new RegExp('^' + value)));
  }
}

const UNPLAYED = '–Not played';
const CASES = [
  {
    venue: 'Meadow Won Court',
    pill: 'You won',
    mine: ['6', '3', '6'],
    theirs: ['4', '6', '2'],
    level: /^Your level went up from [\d.]+ to [\d.]+\.$/
  },
  {
    venue: 'Meadow Lost Court',
    pill: 'You lost',
    mine: ['2', '4', UNPLAYED],
    theirs: ['6', '6', UNPLAYED],
    level: /^Your level went down from [\d.]+ to [\d.]+\.$/
  },
  {
    venue: 'Meadow Draw Court',
    pill: 'Draw',
    mine: ['6', '4', '2 Not finished'],
    theirs: ['4', '6', '1 Not finished'],
    level: /^Your level (went (up|down) from [\d.]+ to|stays at) [\d.]+\.$/
  },
  {
    venue: 'Meadow Short Court',
    pill: 'Incomplete',
    mine: ['6', '3 Not finished', UNPLAYED],
    theirs: ['3', '2 Not finished', UNPLAYED],
    level: null
  },
  {
    venue: 'Meadow Friendly Court',
    pill: 'You won',
    mine: ['6', '6', UNPLAYED],
    theirs: ['3', '3', UNPLAYED],
    level: null
  }
] as const;

test('279/281: result scoreboard and level change', async ({ actor, shot }) => {
  const player = await actor(account('s03-viewer'));
  for (const [index, result] of CASES.entries()) {
    await visit(player, '/notifications');
    await openDetail(player, confirmed(player, result.venue));
    const main = player.getByRole('main');
    await expect(main.getByText(result.pill, { exact: true })).toBeVisible();
    await expect(main).toContainText(`${result.venue} · Group 1`);
    await expectScoreboard(player, [
      { players: ['You', 'Clara Mota'], games: [...result.mine] },
      { players: ['Pablo Serra', 'Irene Vale'], games: [...result.theirs] }
    ]);
    if (result.level) await expect(main.getByText(result.level)).toHaveCount(1);
    else await expect(main.getByText('Your level', { exact: true })).toHaveCount(0);
    await shot(player, `result-${index + 1}`);
  }

  await visit(player, '/notifications');
  await openDetail(player, confirmed(player, 'Meadow Won Court'));
  await player.getByRole('link', { name: 'View match result' }).click();
  await expect(player).toHaveURL(/\/matches\/[0-9a-f-]{36}\?result_group=1&.*#result-group-1$/);
  await expect(player.locator('#result-group-1')).toBeVisible();
  await shot(player, 'match-group');

  const organizer = await actor(account('s03-organizer'));
  await visit(organizer, '/notifications');
  await openDetail(organizer, confirmed(organizer, 'Meadow Won Court'));
  const main = organizer.getByRole('main');
  await expect(main.getByText('Confirmed', { exact: true })).toBeVisible();
  await expectScoreboard(organizer, [
    { players: ['Daniel Torres', 'Clara Mota'], games: ['6', '3', '6'] },
    { players: ['Pablo Serra', 'Irene Vale'], games: ['4', '6', '2'] }
  ]);
  await expect(main.getByText(/\bYou\b/i)).toHaveCount(0);
  await expect(main.getByText('Your level', { exact: true })).toHaveCount(0);
  await shot(organizer, 'result-organizer');
});
