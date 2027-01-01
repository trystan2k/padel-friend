// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Podium, type PodiumEntry } from '../src/features/leagues/Podium';

afterEach(cleanup);

const entry = (name: string, place: 1 | 2 | 3): PodiumEntry => ({
  id: name,
  place,
  placeText: String(place),
  placeLabel: `Place ${place}`,
  name,
  avatarName: name,
  wins: `${10 - place} wins`
});
const items = () => screen.getAllByRole('listitem').map((item) => item.textContent);

describe('Podium', () => {
  it('reads first, second, third with place, name and wins', () => {
    render(<Podium entries={[entry('Tom', 3), entry('Sofia', 1), entry('Carlos', 2)]} />);
    expect(items()).toEqual([
      expect.stringMatching(/^Place 1.*Sofia9 wins1$/),
      expect.stringMatching(/^Place 2.*Carlos8 wins2$/),
      expect.stringMatching(/^Place 3.*Tom7 wins3$/)
    ]);
  });

  it('gives shared places the same block and number', () => {
    const { container } = render(
      <Podium entries={[entry('A', 1), entry('B', 1), entry('C', 3)]} />
    );
    const blocks = [...container.querySelectorAll('li > span:last-child')];
    expect(blocks.map((block) => block.textContent)).toEqual(['1', '1', '3']);
    expect(blocks[0]?.className).toBe(blocks[1]?.className);
    expect(blocks[0]?.className).not.toBe(blocks[2]?.className);
  });

  it.each([1, 2])('draws only %d blocks', (count) => {
    render(<Podium entries={[entry('A', 1), entry('B', 2)].slice(0, count)} />);
    expect(items()).toHaveLength(count);
  });

  it('draws nothing when more than three share the places, or nobody is on it', () => {
    const four = ['A', 'B', 'C', 'D'].map((name) => entry(name, 1));
    expect(render(<Podium entries={four} />).container.innerHTML).toBe('');
    expect(render(<Podium entries={[]} />).container.innerHTML).toBe('');
  });
});
