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

  it('draws a named icon in a decorative glyph tile of the tone', () => {
    const { rerender } = render(<ListRow title="Review" icon="clipboard-check" chevron={false} />);
    const tile = () =>
      screen.getByRole('button').querySelector('svg')?.parentElement?.parentElement;
    expect(tile()?.getAttribute('aria-hidden')).toBe('true');
    const neutral = tile()?.className;
    rerender(<ListRow title="Review" icon="clipboard-check" tone="amber" chevron={false} />);
    expect(tile()?.className).not.toBe(neutral);
    expect(screen.getByRole('button', { name: 'Review' })).toBeTruthy();
  });

  it('tints the tile of a red row', () => {
    const { container, rerender } = render(<ListRow isStatic title="Disputed" icon="flag" />);
    const tile = () => container.querySelector('[aria-hidden="true"]')!.className;
    const neutral = tile();
    rerender(<ListRow isStatic title="Disputed" icon="flag" tone="red" />);
    expect(tile()).not.toBe(neutral);
  });

  it('can drop the chevron', () => {
    render(<ListRow title="Retry" chevron={false} />);
    expect(screen.getByRole('button').querySelector('svg')).toBeNull();
  });

  it('is a plain fact without control, name or chevron when static', () => {
    const { container } = render(<ListRow isStatic title="Past results" meta="Unchanged" />);
    expect(screen.queryByRole('button')).toBeNull();
    const row = container.firstElementChild!;
    expect(row.tagName).toBe('DIV');
    expect(row.getAttribute('aria-labelledby')).toBeNull();
    expect(row.querySelector('svg')).toBeNull();
    expect(row.textContent).toBe('Past resultsUnchanged');
  });
});
