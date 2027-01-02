// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CommunityCard } from '../src/components/ui/CommunityCard/CommunityCard';

afterEach(cleanup);

describe('CommunityCard', () => {
  it('renders a headed community with a hidden glyph, its action and the status slot', () => {
    render(
      <CommunityCard
        name="Padel Collective"
        meta="Public · Madrid · 120 members"
        glyph="P"
        action={<button type="button">Join</button>}
      >
        <output>Joined</output>
      </CommunityCard>
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Padel Collective' })).toBeTruthy();
    expect(screen.getByText('Public · Madrid · 120 members')).toBeTruthy();
    expect(screen.getByText('P').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByRole('button', { name: 'Join' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Joined');
  });

  it('shows a status in place of the action under a lower heading', () => {
    render(
      <CommunityCard
        name="Raqueta Madrid"
        meta="Madrid · 311 members"
        glyph="R"
        headingLevel={3}
        action={<button type="button">Join</button>}
        status={<span>Joined</span>}
      />
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Raqueta Madrid' })).toBeTruthy();
    expect(screen.getByText('Joined')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('stands without an action', () => {
    const { container } = render(<CommunityCard name="Club" meta="Members only" glyph="C" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.textContent).toBe('CClubMembers only');
    expect(container.firstElementChild?.firstElementChild?.children).toHaveLength(2);
  });
});
