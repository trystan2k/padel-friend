// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../src/components/ui/Button/Button';
import { NotificationRow } from '../src/components/ui/NotificationRow/NotificationRow';

afterEach(cleanup);

// The row gives the link its content.
const anchor = createElement('a', { href: '/n/1' });
const time = <time dateTime="2026-01-01T10:00:00Z">4 min</time>;

describe('NotificationRow', () => {
  it('says unread in the link name and describes the link with meta and time', () => {
    render(
      <NotificationRow
        icon="check"
        tone="green"
        title="Result added"
        meta="Northside Padel"
        time={time}
        unread
        unreadLabel="Unread"
        render={anchor}
      />
    );
    const link = screen.getByRole('link', { name: 'Result added Unread' });
    const description = link
      .getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(description).toEqual(['Northside Padel', '4 min']);
  });

  it('replaces whatever content the caller gave the link', () => {
    render(
      <NotificationRow
        icon="check"
        title="Result added"
        time={time}
        unread
        unreadLabel="Unread"
        render={createElement('a', { href: '/n/1' }, 'Caller content')}
      />
    );
    expect(screen.getByRole('link', { name: 'Result added Unread' })).toBeTruthy();
    expect(screen.queryByText('Caller content')).toBeNull();
  });

  it('says nothing about a read row', () => {
    render(
      <NotificationRow
        icon="check"
        title="Result added"
        time={time}
        unreadLabel="Unread"
        render={anchor}
      />
    );
    expect(screen.getByRole('link', { name: 'Result added' })).toBeTruthy();
    expect(screen.queryByText('Unread')).toBeNull();
  });

  it('keeps the buttons outside the link and reaches them by keyboard', async () => {
    const user = userEvent.setup();
    const approve = vi.fn<() => void>();
    const { container } = render(
      <NotificationRow
        avatar={{ name: 'Ana Costa' }}
        title="Ana wants to play"
        time={time}
        unreadLabel="Unread"
        render={anchor}
        actions={[
          <Button key="decline" variant="secondary">
            Decline
          </Button>,
          <Button key="approve" onClick={approve}>
            Approve
          </Button>
        ]}
      />
    );
    expect(container.querySelector('a button, button a, a a, button button')).toBeNull();
    expect(screen.getByText('AC')).toBeTruthy();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link'));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Decline' }));
    await user.tab();
    await user.keyboard('{Enter}');
    expect(approve).toHaveBeenCalledOnce();
  });

  it('is static without a link', () => {
    render(<NotificationRow icon="bell" title="Preview" time="now" unreadLabel="Unread" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Preview')).toBeTruthy();
  });
});
