/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListRow } from '../src/components/ui/ListRow/ListRow';

afterEach(cleanup);

describe('ListRow', () => {
  it('is a button by default, named by its title and described by its meta line', () => {
    render(<ListRow title="Make admin" meta="Can manage members" glyph="★" />);
    const row = screen.getByRole('button', {
      name: 'Make admin',
      description: 'Can manage members'
    });
    expect(row.getAttribute('type')).toBe('button');
    expect(screen.getByText('★').getAttribute('aria-hidden')).toBe('true');
    expect(row.querySelector('svg')).not.toBeNull();
  });

  it('keeps the element, handlers and attributes of the rendered destination', () => {
    const onClick = vi.fn<(event: React.MouseEvent) => void>((event) => event.preventDefault());
    // ListRow supplies the name from its title.
    // oxlint-disable-next-line jsx-a11y/control-has-associated-label
    render(<ListRow title="History" render={<a href="/matches/past" onClick={onClick} />} />);
    const link = screen.getByRole('link', { name: 'History' });
    expect(link.getAttribute('href')).toBe('/matches/past');
    expect(link.getAttribute('aria-describedby')).toBeNull();
    expect(link.getAttribute('role')).toBeNull();
    fireEvent.click(link);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('can drop the chevron', () => {
    render(<ListRow title="Retry" chevron={false} />);
    expect(screen.getByRole('button').querySelector('svg')).toBeNull();
  });
});
