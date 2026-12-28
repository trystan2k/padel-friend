import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, pills, region, score, visit } from '../helpers';

type Entry = {
  venue: string;
  daysAgo: number;
  title: string;
  meta: string;
  sets?: string[];
  change?: RegExp;
  letter?: string;
};
const GAIN = /\+\d/;
const LOSS = /[-−]\d/;
// Newest first. The player is on team B, so their games come first.
const ENTRIES: Entry[] = [
  { venue: 'Poplar Ranked Court', daysAgo: 2, title: 'Won with Joao Melo', meta: 'Ranked', sets: ['6-4', '6-3'], change: GAIN, letter: 'W' },
  { venue: 'Poplar Lost Court', daysAgo: 3, title: 'Lost with Joao Melo', meta: 'Competitive', sets: ['2-6', '4-6'], change: LOSS, letter: 'L' },
  { venue: 'Poplar Draw Court', daysAgo: 4, title: 'Draw with Joao Melo', meta: 'Competitive', sets: ['4-6', '6-4', '1-2'], letter: 'D' },
  { venue: 'Poplar Short Court', daysAgo: 5, title: 'Incomplete with Joao Melo', meta: 'Friendly', sets: ['3-6', '2-3'] },
  { venue: 'Poplar Disputed Court', daysAgo: 6, title: 'Disputed', meta: 'under review' },
  { venue: 'Poplar Pending Court', daysAgo: 7, title: 'Waiting for confirmation', meta: 'Competitive' },
  { venue: 'Poplar Silent Court', daysAgo: 8, title: 'No result yet', meta: 'Poplar Silent Court' },
  { venue: 'Poplar Cancelled Court', daysAgo: 9, title: 'Cancelled', meta: 'no result' },
  { venue: 'Poplar Reserve Court', daysAgo: 10, title: 'Reserve, did not play', meta: 'group never filled' },
  { venue: 'Poplar November Court', daysAgo: 40, title: 'Won with Joao Melo', meta: 'Friendly', sets: ['6-3', '6-4'], letter: 'W' }
];

/** The month heading of a match, in the community's zone. */
const monthOf = (daysAgo: number) =>
  new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'Europe/Madrid' }).format(
    new Date(Date.now() - daysAgo * 86_400_000)
  );

test('287/290: one history by month', async ({ actor, shot }) => {
  const player = await actor(account('s07-player'));
  await visit(player, '/matches/past');
  const months = [...new Set(ENTRIES.map((entry) => monthOf(entry.daysAgo)))];
  const headings = player.getByRole('main').getByRole('heading', { level: 2 });
  // The pending result is also waiting for this player.
  await expect(headings).toHaveText(['Needs your review', ...months]);

  const rows = months.map((month) => region(player, month).getByRole('list').getByRole('link'));
  for (const [index, month] of months.entries())
    await expect(rows[index]!).toHaveCount(
      ENTRIES.filter((entry) => monthOf(entry.daysAgo) === month).length
    );
  const rowOf = (entry: Entry) => {
    const month = monthOf(entry.daysAgo);
    const position = ENTRIES.filter((other) => monthOf(other.daysAgo) === month).indexOf(entry);
    return rows[months.indexOf(month)]!.nth(position);
  };

  for (const entry of ENTRIES) {
    const row = rowOf(entry);
    await expect(row).toHaveAccessibleName(entry.title);
    await expect(row).toContainText(entry.meta);
    await expect(row).toContainText('Poplar Padel');
    if (entry.letter) await expect(row.getByText(entry.letter, { exact: true })).toBeVisible();
    if (entry.sets)
      for (const set of entry.sets) await expect(row).toContainText(score(set));
    else await expect(row).not.toContainText(/\d\u2060?–\u2060?\d/);
    if (entry.change) await expect(row).toContainText(entry.change);
    // A level change never shows for a result that is not confirmed.
    if (!entry.sets) await expect(row).not.toContainText(/Rating|[+−]\d/);
  }
  await shot(player, 'history');

  // Each row opens its page.
  for (const entry of ENTRIES) {
    await visit(player, '/matches/past');
    await rowOf(entry).click();
    await expect(player).toHaveURL(
      entry.sets
        ? /\/matches\/[0-9a-f-]{36}\/groups\/[0-9a-f-]{36}$/
        : /\/matches\/[0-9a-f-]{36}$/
    );
    // The list names the venue too, so first see that it is gone.
    await expect(
      player.getByRole('heading', { level: 1, name: 'Matches', exact: true })
    ).toHaveCount(0);
    const main = player.getByRole('main');
    await expect(main).toContainText(entry.venue);
    if (entry.meta === 'Ranked') {
      await expect(main.getByRole('link', { name: /Poplar League/ })).toHaveAttribute(
        'href',
        /\/leagues\/[0-9a-f-]{36}/
      );
      expect(await main.innerText(), 'URL shown as text').not.toMatch(/https?:\/\/|\/leagues\//);
      await shot(player, 'ranked-result');
    }
  }

  // A cancelled match that has not started is still upcoming.
  await visit(player, '/matches/my');
  await expect(pills(card(player, 'Poplar Future Court'))).toContainText(['Cancelled']);
  await shot(player, 'my-future-cancelled');
});
