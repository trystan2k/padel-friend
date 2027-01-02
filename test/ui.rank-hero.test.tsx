// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { gapPositions, stopCenters } from '../src/components/ui/RankHero/gap-positions';
import { RankHero, type RankStop } from '../src/components/ui/RankHero/RankHero';

afterEach(cleanup);

const stop = (name: string, value: number): RankStop => ({
  name,
  avatarName: name,
  value,
  valueText: value.toFixed(2)
});
const you = stop('You', 3.82);
const ana = stop('Ana', 3.78);
const miguel = stop('Miguel', 3.97);

const drawn = (container: HTMLElement) => container.querySelector('p + div[aria-hidden="true"]');
const names = (container: HTMLElement) =>
  ['Ana', 'You', 'Miguel'].filter((name) => drawn(container)?.textContent?.includes(name));

describe('gap line positions', () => {
  it('places each value between the lowest and the highest', () => {
    expect(gapPositions([1, 2, 5])).toEqual([0, 0.25, 1]);
  });

  it('spreads equal values and centres a single one', () => {
    expect(gapPositions([3, 3])).toEqual([0, 1]);
    expect(gapPositions([3, 3, 3])).toEqual([0, 0.5, 1]);
    expect(gapPositions([3])).toEqual([0.5]);
  });

  it('is a percentage of the line, with a middle stop held a stop width from the ends', () => {
    const [first, middle, last] = stopCenters(gapPositions([3.821, 3.822, 3.823]));
    expect(first).toContain('* 0)');
    expect(last).toContain('* 1)');
    expect(first).toContain('100%');
    expect(middle).toMatch(/^clamp\(/);
    expect(middle).toContain('var(--space-40) * 2');
    expect(stopCenters([0, 1]).every((center) => !center.startsWith('clamp'))).toBe(true);
  });
});

describe('RankHero', () => {
  const gap = { self: you, label: '0.15 to catch up', summary: 'Miguel 3.97, you 3.82.' };

  it('draws both neighbours and reads the sentences, not the line', () => {
    const { container } = render(
      <RankHero figure="#4" label="of 86 members" gap={{ ...gap, behind: ana, ahead: miguel }} />
    );
    expect(names(container)).toEqual(['Ana', 'You', 'Miguel']);
    expect(screen.getByText(gap.summary).closest('[aria-hidden]')).toBeNull();
    expect(screen.getByText(gap.label).closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText('#4')).toBeTruthy();
  });

  it.each([
    ['first place', { behind: ana }, ['Ana', 'You']],
    ['last place', { ahead: miguel }, ['You', 'Miguel']],
    ['equal values', { ahead: stop('Miguel', 3.82) }, ['You', 'Miguel']]
  ])('draws the neighbours of %s', (_, neighbours, expected) => {
    const { container } = render(
      <RankHero figure="#1" label="of 2" gap={{ ...gap, ...neighbours }} />
    );
    expect(names(container)).toEqual(expected);
  });

  it('never breaks a name inside a word: a stop has room, then the name is shortened', () => {
    const source = readFileSync('src/components/ui/RankHero/rank-hero.styles.ts', 'utf8');
    const name = /\n {2}stopName: \{([\s\S]*?)\n {2}\}/.exec(source)?.[1];
    // The hero card around it allows a break anywhere, so the name has to refuse it.
    expect(name).toContain("overflowWrap: 'normal'");
    expect(name).toContain("textOverflow: 'ellipsis'");
    expect(source).toContain("const stopWidth = 'calc(var(--space-40) * 2)'");
  });

  it('keeps a long name whole in the sentences, however it is drawn', () => {
    const summary = 'Maximiliano 3.97, you 3.82.';
    render(
      <RankHero
        figure="#2"
        label="of 5"
        gap={{ ...gap, summary, ahead: stop('Maximiliano', 3.97) }}
      />
    );
    expect(screen.getByText(summary).closest('[aria-hidden]')).toBeNull();
  });

  it('draws no line for a player alone', () => {
    const { container } = render(<RankHero figure="#1" label="of 1 member" gap={gap} />);
    expect(drawn(container)).toBeNull();
    expect(screen.queryByText(gap.label)).toBeNull();
  });
});
