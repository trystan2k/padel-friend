/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IconButton } from '../src/components/ui/IconButton/IconButton';
import { IconButtonLink } from '../src/components/ui/IconButton/IconButtonLink';

vi.mock('@tanstack/react-router', async () => {
  const { createElement } = await import('react');
  return {
    Link: ({ to, children, ...props }: { to: string; children: React.ReactNode }) =>
      createElement('a', { ...props, href: to }, children)
  };
});

afterEach(cleanup);

describe('IconButton', () => {
  it('is a named button that hides its icon and runs its action', () => {
    const onClick = vi.fn<() => void>();
    render(<IconButton label="Edit profile" icon="*" onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Edit profile' });
    expect(button.getAttribute('type')).toBe('button');
    expect(screen.getByText('*').getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is a link for navigation, with a badge that stays out of the name', () => {
    render(<IconButtonLink to="/notifications" label="3 unread" icon="*" badge="3" />);
    const link = screen.getByRole('link', { name: '3 unread' });
    expect(link.getAttribute('href')).toBe('/notifications');
    expect(screen.getByText('3').getAttribute('aria-hidden')).toBe('true');
  });
});
