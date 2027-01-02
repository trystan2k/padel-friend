/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommunityRow } from '../src/components/ui/CommunityRow/CommunityRow';

afterEach(cleanup);

describe('CommunityRow', () => {
  it('is one button, named by the community and described by its note', () => {
    const { container } = render(
      <CommunityRow name="Pádel & Amigos" note="24 members" glyph="P" />
    );
    const row = screen.getByRole('button', {
      name: 'Pádel & Amigos',
      description: '24 members'
    });
    expect(row.getAttribute('type')).toBe('button');
    expect(row.getAttribute('aria-current')).toBeNull();
    expect(row.getAttribute('aria-busy')).toBeNull();
    expect(screen.getByText('P').getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('announces the current community', () => {
    render(<CommunityRow state="current" name="Northside Padel" note="248 members" glyph="N" />);
    const row = screen.getByRole('button', { name: 'Northside Padel' });
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(row.querySelectorAll('svg')).toHaveLength(1);
  });

  it('opens a waiting row as a link that reads its pill', () => {
    const onClick = vi.fn<(event: React.MouseEvent) => void>((event) => event.preventDefault());
    render(
      <CommunityRow
        state="waiting"
        name="Padel Chamberí"
        note="Sofía invited you"
        glyph="P"
        status={<span>Invited</span>}
        // CommunityRow supplies the name from the community.
        // oxlint-disable-next-line jsx-a11y/control-has-associated-label
        render={<a href="/notifications" onClick={onClick} />}
      />
    );
    const link = screen.getByRole('link', {
      name: 'Padel Chamberí',
      description: 'Sofía invited you Invited'
    });
    expect(link.getAttribute('href')).toBe('/notifications');
    expect(screen.queryByRole('button')).toBeNull();
    expect(link.querySelectorAll('svg')).toHaveLength(1);
    fireEvent.click(link);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('marks a busy row and shows the spinner in place of its icon', () => {
    render(<CommunityRow name="Club" note="3 members" glyph="C" busy />);
    const row = screen.getByRole('button', { name: 'Club' });
    expect(row.getAttribute('aria-busy')).toBe('true');
    expect(row.querySelectorAll('svg')).toHaveLength(1);
  });
});
