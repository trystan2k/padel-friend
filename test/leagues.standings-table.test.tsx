// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { StandingsTable, type StandingsTableRow } from '../src/features/leagues/StandingsTable';

afterEach(cleanup);

const labels = {
  place: { short: '#', full: 'Place' },
  player: 'Player',
  played: { short: 'P', full: 'Played' },
  record: { short: 'W–L–D', full: 'Wins, losses, draws' },
  sets: { short: 'Sets', full: 'Set difference' },
  formerPlayer: 'Former player'
};
const row = (place: number, extra: Partial<StandingsTableRow> = {}): StandingsTableRow => ({
  id: String(place),
  place: String(place),
  name: `Player ${place}`,
  played: '8',
  record: '7–1–0',
  recordLabel: '7 wins, 1 loss, 0 draws',
  sets: '+9',
  ...extra
});
const rows = [1, 2, 3, 4, 5].map((place) => row(place));
const table = () => screen.getByRole('table', { name: 'Standings' });
const players = () =>
  within(table())
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent);

describe('StandingsTable', () => {
  it('gives names more room below 360px', () => {
    const source = readFileSync('src/features/leagues/standings-table.styles.ts', 'utf8');
    expect(source).toContain("const narrow = '@media (max-width: 359px)'");
    expect(source).toMatch(/cell: \{[^}]*\[narrow\]: 'var\(--space-6\)'/);
    for (const edge of ['first', 'last'])
      expect(source).toMatch(
        new RegExp(`\\b${edge}: \\{[^{}]*\\{[^}]*\\[narrow\\]: 'var\\(--space-8\\)'`)
      );
    // The Sets column gives up its spare width too.
    expect(source).toMatch(/\bsetsWidth: \{[^{}]*minWidth: \{[^}]*\[narrow\]/);
  });

  it('never breaks a name inside a word: it shortens it, and keeps it whole in the text', () => {
    const source = readFileSync('src/features/leagues/standings-table.styles.ts', 'utf8');
    const name = /\n {2}name: \{([\s\S]*?)\n {2}\}/.exec(source)?.[1];
    // The player cell allows a break anywhere, so the name has to refuse it.
    expect(name).toContain("overflowWrap: 'normal'");
    expect(name).toContain("overflow: 'hidden'");
    expect(name).toContain("textOverflow: 'ellipsis'");
    // Without it a long word widens the column and the card scrolls instead.
    expect(name).toContain("contain: 'inline-size'");
    render(
      <StandingsTable
        aria-label="Standings"
        labels={labels}
        rows={[row(1, { name: 'Maximiliano Alburquerque' })]}
      />
    );
    expect(screen.getByRole('rowheader', { name: 'Maximiliano Alburquerque' })).toBeTruthy();
  });

  it('is a table with full column names', () => {
    render(<StandingsTable aria-label="Standings" labels={labels} rows={rows} />);
    const names = within(table())
      .getAllByRole('columnheader')
      .map((cell) =>
        [...cell.childNodes]
          .filter((node) => !(node instanceof Element && node.getAttribute('aria-hidden')))
          .map((node) => node.textContent)
          .join('')
      );
    expect(names).toEqual(['Place', 'Player', 'Played', 'Wins, losses, draws', 'Set difference']);
  });

  it('says the record, a shared place, the note and a missing name in text', () => {
    render(
      <StandingsTable
        aria-label="Standings"
        labels={labels}
        rows={[
          row(1, { name: null, sharedLabel: 'Shared place 1' }),
          row(2, { note: '3 more to qualify', tag: 'Provisional', self: true })
        ]}
      />
    );
    const [, former, own] = within(table()).getAllByRole('row');
    expect(former?.textContent).toContain('Shared place 1');
    expect(former?.textContent).toContain('Former player');
    expect(former?.textContent).toContain('7 wins, 1 loss, 0 draws');
    expect(own?.textContent).toContain('Provisional3 more to qualify');
    expect(own?.getAttribute('aria-current')).toBe('true');
  });

  it('adds the viewer after the first rows, with the real place, until all are shown', async () => {
    const user = userEvent.setup();
    render(
      <StandingsTable
        aria-label="Standings"
        labels={labels}
        rows={rows.map((item) => (item.place === '5' ? { ...item, self: true } : item))}
        limit={{ rows: 2, showAllLabel: 'Show all 5 players' }}
      />
    );
    expect(players()).toEqual(['Player 1', 'Player 2', 'Player 5']);
    expect(within(table()).getByRole('cell', { name: '5' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Show all 5 players' }));
    expect(players()).toHaveLength(5);
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Player 3');
  });

  it('offers no button when every row fits', () => {
    render(
      <StandingsTable
        aria-label="Standings"
        labels={labels}
        rows={rows}
        limit={{ rows: 5, showAllLabel: 'Show all' }}
      />
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(players()).toHaveLength(5);
  });
});
