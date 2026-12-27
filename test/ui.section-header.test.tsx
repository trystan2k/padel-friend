/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionHeader } from '../src/components/ui/SectionHeader/SectionHeader';

afterEach(cleanup);

describe('SectionHeader', () => {
  it('names a section with a heading of the level and id the caller chooses', () => {
    render(
      <section aria-labelledby="places">
        <SectionHeader title="Places at your level" level={2} id="places" />
      </section>
    );
    expect(screen.getByRole('region', { name: 'Places at your level' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2 }).id).toBe('places');
  });

  it('ends with the caller link, outside the heading', () => {
    render(<SectionHeader title="Matches" level={3} link={<a href="/matches">See all</a>} />);
    const heading = screen.getByRole('heading', { level: 3, name: 'Matches' });
    expect(heading.contains(screen.getByRole('link', { name: 'See all' }))).toBe(false);
  });

  it('can end with a plain-text tag instead', () => {
    render(<SectionHeader title="Notes" level={4} tag="Optional" />);
    expect(screen.getByText('Optional').tagName).toBe('SPAN');
    expect(screen.queryByRole('link')).toBeNull();
  });
});
