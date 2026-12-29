/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CourtLineup, type CourtSide } from '../src/components/ui/CourtLineup/CourtLineup';

afterEach(cleanup);

const level = (value: string) => ({ text: value, spoken: `level ${value}` });
const sides: [CourtSide, CourtSide] = [
  {
    label: 'Your side',
    places: [
      { label: 'You', name: 'Thiago Ramos', level: level('3.82'), isSelf: true },
      { label: 'Ana', name: 'Ana Moreno', level: level('3.78') }
    ]
  },
  {
    label: 'Other side',
    places: [
      { label: 'Maximiliano Alexander', name: 'Maximiliano Alexander' },
      { free: true, label: 'Free' }
    ]
  }
];

const read = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('CourtLineup', () => {
  it('reads one list per side, in court order, with full names and spoken levels', () => {
    render(<CourtLineup sides={sides} />);
    expect(screen.getAllByRole('list').map((list) => list.getAttribute('aria-label'))).toEqual([
      'Your side',
      'Other side'
    ]);
    expect(read('Your side')).toEqual(['You, level 3.82', 'Ana, level 3.78']);
    expect(read('Other side')).toEqual(['Maximiliano Alexander', 'Free']);
  });

  it('reads the spoken name in place of the one drawn', () => {
    const [mine, other] = sides;
    render(
      <CourtLineup
        sides={[
          {
            ...mine,
            places: [mine.places[0], { label: 'Ana', spokenName: 'Ana Moreno', name: 'Ana Moreno' }]
          },
          other
        ]}
      />
    );
    expect(read('Your side')).toEqual(['You, level 3.82', 'Ana Moreno']);
  });

  it('hides the drawing, which shows initials, visible levels and free places', () => {
    const { container } = render(<CourtLineup sides={sides} />);
    const drawing = container.querySelector('[aria-hidden="true"]');
    expect(drawing?.textContent).toContain('TRYou · 3.82');
    expect(drawing?.textContent).toContain('AMAna · 3.78');
    expect(drawing?.textContent).toContain('Free');
    expect(drawing?.querySelectorAll('svg')).toHaveLength(1);
    expect(drawing?.querySelector('ul')).toBeNull();
  });

  it('reads one list of four in joining order, with the place to take in its own words', () => {
    const { container } = render(
      <CourtLineup
        list="Group 2"
        sides={[
          { places: sides[0].places },
          {
            places: [
              { free: true, claim: true, label: 'Your place' },
              { free: true, label: 'Free' }
            ]
          }
        ]}
      />
    );
    expect(screen.getAllByRole('list')).toHaveLength(1);
    expect(read('Group 2')).toEqual(['You, level 3.82', 'Ana, level 3.78', 'Your place', 'Free']);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toContain('Your place');
  });
});
