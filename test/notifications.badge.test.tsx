/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationBadge } from '../src/features/notifications/NotificationBadge';

type GetCount = () => Promise<number>;

const mocks = vi.hoisted(() => ({ count: vi.fn<GetCount>() }));

vi.mock('../src/features/notifications/notifications.functions', () => ({
  getMyUnreadNotificationCount: mocks.count
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) => {
      if (key === 'notifications.title' || key === 'notifications.badgeUnknown')
        return 'Notifications';
      if (key === 'notifications.badge_one')
        return `Notifications · ${options?.count} unread notification`;
      if (key === 'notifications.badge_other')
        return `Notifications · ${options?.count} unread notifications`;
      return key;
    }
  })
}));
vi.mock('@tanstack/react-router', async () => {
  const { createElement } = await import('react');
  return {
    Link: ({ to, children, ...props }: { to: string; children: React.ReactNode }) =>
      createElement('a', { ...props, href: to }, children)
  };
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('notification badge', () => {
  it('caps the visible count while keeping the full count in the accessible name', async () => {
    const { rerender } = render(<NotificationBadge count={125} />);

    expect(
      screen.getByRole('link', { name: 'Notifications · 125 unread notifications' })
    ).toBeTruthy();
    expect(screen.getByText('99+')).toBeTruthy();
    rerender(<NotificationBadge count={126} />);
    await waitFor(() =>
      expect(
        screen.getByText('Notifications · 126 unread notifications', {
          selector: '[aria-live="polite"]'
        })
      ).toBeTruthy()
    );
  });

  it('keeps the visible link and omits a misleading zero when the count is unknown', () => {
    render(<NotificationBadge count={null} />);

    expect(screen.getByRole('link', { name: 'Notifications' })).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('draws no badge with nothing unread, and still names the zero', () => {
    render(<NotificationBadge count={0} />);

    expect(
      screen.getByRole('link', { name: 'Notifications · 0 unread notifications' })
    ).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('reads nothing by itself on return: the count belongs to the page read', async () => {
    const { rerender } = render(<NotificationBadge count={8} />);

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(mocks.count).not.toHaveBeenCalled();
    rerender(<NotificationBadge count={9} />);
    expect(
      screen.getByRole('link', { name: 'Notifications · 9 unread notifications' })
    ).toBeTruthy();
  });
});
