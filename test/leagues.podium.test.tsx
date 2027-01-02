// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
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
  it('never breaks a name inside a word: it shortens it and makes room under 390px', () => {
    const source = readFileSync('src/features/leagues/podium.styles.ts', 'utf8');
    const name = /\n {2}name: \{([\s\S]*?)\n {2}\}/.exec(source)?.[1];
    // The hero card around it allows a break anywhere, so the name has to refuse it.
    expect(name).toContain("overflowWrap: 'normal'");
    expect(name).toContain("overflow: 'hidden'");
    expect(name).toContain("textOverflow: 'ellipsis'");
    expect(source).toContain("const narrow = '@media (max-width: 389px)'");
    expect(source).toMatch(/card: \{[^\n]*\[narrow\]: 'var\(--space-12\)'/);
  });

  it('keeps a long name whole in the text, however it is drawn', () => {
    render(<Podium entries={[entry('Maximiliano', 1)]} />);
    expect(screen.getByText('Maximiliano')).toBeTruthy();
  });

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
