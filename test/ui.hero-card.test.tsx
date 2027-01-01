// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HeroCard } from '../src/components/ui/HeroCard/HeroCard';

afterEach(cleanup);

describe('HeroCard', () => {
  it('reads header, figure, label, detail and content in that order', () => {
    const { container } = render(
      <HeroCard header={<h2>Autumn</h2>} figure="#2" label="of 12 players" detail="1 win behind">
        <p>Season</p>
      </HeroCard>
    );
    expect(container.textContent).toBe('Autumn#2of 12 players1 win behindSeason');
  });

  it('draws no heading row without figure, label or detail', () => {
    const { container } = render(
      <HeroCard>
        <p>Only this</p>
      </HeroCard>
    );
    expect(container.firstElementChild?.children).toHaveLength(1);
  });

  it('keeps the semantics of a caller element', () => {
    render(<HeroCard render={<section />} aria-label="Your place" label="of 3" />);
    expect(screen.getByRole('region', { name: 'Your place' })).toBeTruthy();
  });
});
