// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Scoreboard } from '../src/components/ui/Scoreboard/Scoreboard';

afterEach(cleanup);

type Props = Parameters<typeof Scoreboard>[0];

const teams: Props['teams'] = {
  a: [
    { label: 'Mariana Costa', name: 'Mariana Costa' },
    { label: 'Former player', name: null }
  ],
  b: [
    { label: 'You', name: 'Tiago Rocha', isViewer: true },
    { label: '🎾 Leo', name: '🎾 Leo' }
  ]
};

function board(props: Partial<Props> = {}) {
  return (
    <Scoreboard
      title="Sun 17 Nov, 11:00"
      place="Northside Padel"
      pill={{ label: 'You won', tone: 'highlight', icon: 'trophy' }}
      teams={teams}
      viewerSide="b"
      winner="b"
      confirmed
      sets={[
        { a: 4, b: 6 },
        { a: 5, b: 7 }
      ]}
      labels={{
        table: 'Result',
        pairs: 'Pair',
        set: (number) => `Set ${number}`,
        notPlayed: 'Not played',
        notFinished: 'Not finished'
      }}
      {...props}
    />
  );
}

const rows = () => within(screen.getByRole('table', { name: 'Result' })).getAllByRole('row');
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

describe('Scoreboard', () => {
  it('reads as a table of pairs by sets, with the viewer pair first', () => {
    render(board());
    const [head, first, second] = rows();
    expect(
      within(head!)
        .getAllByRole('columnheader')
        .map((header) => header.textContent)
    ).toEqual(['Pair', '1Set 1', '2Set 2']);
    expect(within(first!).getByRole('rowheader').textContent).toContain('You🎾 Leo');
    expect(cells(first!)).toEqual(['6', '7']);
    expect(within(second!).getByRole('rowheader').textContent).toContain(
      'Mariana CostaFormer player'
    );
    expect(cells(second!)).toEqual(['4', '5']);
    expect(screen.getByText('Northside Padel')).toBeTruthy();
    expect(screen.getByText('?')).toBeTruthy();
  });

  it.each<[string, Props['sets'], string[]]>([
    [
      'one set each',
      [
        { a: 6, b: 4 },
        { a: 4, b: 6 }
      ],
      ['4', '6', '–Not played']
    ],
    [
      'an unfinished second set',
      [
        { a: 6, b: 4 },
        { a: 5, b: 2, unfinished: true }
      ],
      ['4', '2 Not finished', '–Not played']
    ]
  ])('keeps the third set column after %s', (_case, sets, expected) => {
    render(board({ sets, viewerSide: null }));
    expect(cells(rows()[2]!)).toEqual(expected);
  });

  it('keeps the order of the result when the viewer did not play', () => {
    render(board({ viewerSide: null }));
    expect(within(rows()[1]!).getByRole('rowheader').textContent).toContain('Mariana Costa');
  });

  it('shows one set and a third set', () => {
    const { rerender } = render(board({ sets: [{ a: 6, b: 2 }, null] }));
    expect(cells(rows()[1]!)).toEqual(['2', '–Not played', '–Not played']);
    rerender(
      board({
        sets: [
          { a: 6, b: 4 },
          { a: 4, b: 6 },
          { a: 3, b: 6 }
        ]
      })
    );
    expect(cells(rows()[1]!)).toEqual(['4', '6', '6']);
  });

  it('says that an unfinished set was not finished', () => {
    render(
      board({
        winner: null,
        pill: { label: 'Incomplete', tone: 'neutral' },
        sets: [
          { a: 6, b: 4 },
          { a: 3, b: 2, unfinished: true }
        ]
      })
    );
    expect(cells(rows()[1]!)).toEqual(['4', '2 Not finished', '–Not played']);
    expect(screen.getByText('Incomplete')).toBeTruthy();
  });

  it('lights the winners only when confirmed, and no pair on a draw', () => {
    const names = () =>
      rows()
        .slice(1)
        .map((row) => within(row).getByRole('rowheader').querySelector('div > span:last-child')!);
    const { rerender } = render(board());
    const [winners, losers] = names().map((node) => node.className);
    expect(winners).not.toBe(losers);
    rerender(board({ confirmed: false }));
    expect(names().map((node) => node.className)).toEqual([losers, losers]);
    rerender(board({ winner: null }));
    expect(names().map((node) => node.className)).toEqual([losers, losers]);
    // With equal pairs nobody is dimmed, and the viewer's pair (drawn first) is bold.
    rerender(board({ confirmed: false, equalPairs: true }));
    const [viewer, other] = names().map((node) => node.className);
    expect(viewer).toBe(winners);
    expect(other).not.toBe(losers);
    // A confirmed winner changes nothing for the other pair then: still not dimmed.
    rerender(board({ equalPairs: true }));
    expect(names().map((node) => node.className)).toEqual([winners, other]);
  });

  it.each([
    ['You won', 'highlight', 'trophy'],
    ['Not sent', 'neutral', 'pencil'],
    ['Pending', 'warning', undefined],
    ['Disputed', 'danger', undefined],
    ['Confirmed', 'positive', undefined]
  ] as const)('shows the %s pill', (label, tone, icon) => {
    render(board({ pill: { label, tone, ...(icon && { icon }) } }));
    const pill = screen.getByText(label);
    expect(pill.querySelector('svg') !== null).toBe(icon !== undefined);
  });
});

describe('Scoreboard draft', () => {
  it('has a column only for each played set and bolds no winner', () => {
    render(board({ draft: true, sets: [{ a: 6, b: 4 }, { a: 2, b: 3, unfinished: true }, null] }));
    const [head, first] = rows();
    expect(within(head!).getAllByRole('columnheader')).toHaveLength(3);
    expect(cells(first!)).toHaveLength(2);
  });
});
