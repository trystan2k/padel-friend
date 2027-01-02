// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { RankRow } from '../src/components/ui/RankRow/RankRow';
import { ListCard } from '../src/components/ui/ListCard/ListCard';

afterEach(cleanup);

const base = {
  place: '4',
  placeLabel: 'Place 4, shared',
  name: 'Ana',
  avatarName: 'Ana',
  value: '3.82'
};
const text = (element: Element) =>
  [...element.querySelectorAll('span')]
    .filter((node) => !node.closest('[aria-hidden="true"]') && node.children.length === 0)
    .map((node) => node.textContent);

describe('RankRow', () => {
  it('says the place, the movement and the value in text', () => {
    const { container } = render(
      <RankRow
        {...base}
        movement={{ direction: 'up', places: '2', label: 'Up 2 places' }}
        note="29 matches"
      />
    );
    expect(text(container)).toEqual([
      'Place 4, shared',
      'Up 2 places',
      'Ana',
      '29 matches',
      '3.82'
    ]);
  });

  it('draws nothing for an unchanged or new player', () => {
    const { container } = render(<RankRow {...base} />);
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.queryByText(/places/)).toBeNull();
  });

  it('is one link, without nested controls, when given an address', () => {
    render(
      <ListCard render={<ol />}>
        <RankRow
          {...base}
          name="Ana (you)"
          self
          render={createElement('a', { href: '/players/1' })}
        />
        <RankRow {...base} name="Bo" avatarName="Bo" place="100" placeLabel="Place 100" />
      </ListCard>
    );
    const link = screen.getByRole('link', { name: /Ana \(you\)/ });
    expect(link.querySelector('a, button')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Place 100')).toBeTruthy();
  });

  it.each([
    ['', '?'],
    ['🎾 Smash', '🎾S'],
    ['A'.repeat(80), 'A']
  ])('survives the name %j', (name, initials) => {
    const { container } = render(<RankRow {...base} name={name} avatarName={name || null} />);
    expect(container.textContent).toContain(initials);
  });
});
