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

  it.each([IconButton, 'link'] as const)('offers a 44px size beside the 48px default', (kind) => {
    const element = (size?: 'md' | 'sm') =>
      kind === 'link' ? (
        <IconButtonLink to="/notifications" label="Alerts" icon="*" size={size} />
      ) : (
        <IconButton label="Alerts" icon="*" size={size} />
      );
    const role = kind === 'link' ? 'link' : 'button';
    const { rerender } = render(element());
    const byDefault = screen.getByRole(role).className;
    rerender(element('md'));
    expect(screen.getByRole(role).className).toBe(byDefault);
    rerender(element('sm'));
    expect(screen.getByRole(role).className).not.toBe(byDefault);
    expect(screen.getByRole(role).getAttribute('size')).toBeNull();
  });

  it.each(['1', '99', '99+'])('draws the unread count %s outside the accessible name', (count) => {
    render(<IconButton label={`${count} unread`} icon="*" badge={count} size="sm" />);
    expect(screen.getByRole('button', { name: `${count} unread` }).textContent).toContain(count);
  });

  it('is a link for navigation, with a badge that stays out of the name', () => {
    render(<IconButtonLink to="/notifications" label="3 unread" icon="*" badge="3" />);
    const link = screen.getByRole('link', { name: '3 unread' });
    expect(link.getAttribute('href')).toBe('/notifications');
    expect(screen.getByText('3').getAttribute('aria-hidden')).toBe('true');
  });
});
