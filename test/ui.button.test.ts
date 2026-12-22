/**
 * @vitest-environment jsdom
 */
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { Button } from '../src/components/ui/Button/Button';
import { ButtonAnchor, ButtonLink } from '../src/components/ui/Button/ButtonLink';
import { Icon } from '../src/components/ui/Icon/Icon';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) =>
    createElement('a', { ...props, href: to }, children)
}));

afterEach(cleanup);

describe('Button', () => {
  it('renders a native button with type button by default', () => {
    render(createElement(Button, null, 'Start'));

    const button = screen.getByRole('button', { name: 'Start' });
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
  });

  it('passes the type prop through for submit buttons', () => {
    render(createElement(Button, { type: 'submit' }, 'Sign in'));

    expect(screen.getByRole('button', { name: 'Sign in' }).getAttribute('type')).toBe('submit');
  });

  it('preserves caller className and style alongside StyleX styles', () => {
    render(
      createElement(
        Button,
        { className: 'consumer-button', style: { backgroundColor: 'rebeccapurple' } },
        'Custom'
      )
    );

    const button = screen.getByRole('button', { name: 'Custom' });
    expect(button.classList.contains('consumer-button')).toBe(true);
    expect(button.classList.length).toBeGreaterThan(1);
    expect(button.style.backgroundColor).toBe('rebeccapurple');
  });

  it('renders the primary and secondary variants as buttons', () => {
    render(
      createElement(
        'div',
        null,
        createElement(Button, { variant: 'primary' }, 'Primary'),
        createElement(Button, { variant: 'secondary' }, 'Secondary')
      )
    );

    expect(screen.getByRole('button', { name: 'Primary' }).tagName).toBe('BUTTON');
    expect(screen.getByRole('button', { name: 'Secondary' }).tagName).toBe('BUTTON');
  });

  it('renders the destructive and large variants as enabled buttons', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn<() => void>();
    render(createElement(Button, { variant: 'destructive', size: 'lg', onClick }, 'Remove'));

    const button = screen.getByRole('button', { name: 'Remove' });
    expect(button.hasAttribute('disabled')).toBe(false);
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is keyboard focusable while enabled and fires the click handler', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn<() => void>();
    render(createElement(Button, { onClick }, 'Save'));

    const button = screen.getByRole('button', { name: 'Save' });
    await user.tab();
    expect(document.activeElement).toBe(button);

    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('rejects clicks while disabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn<() => void>();
    render(createElement(Button, { disabled: true, onClick }, 'Save'));

    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.hasAttribute('disabled')).toBe(true);

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('exposes the busy state and rejects clicks while busy', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn<() => void>();
    render(createElement(Button, { busy: true, onClick }, 'Save'));

    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(true);

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('drops aria-busy when not busy', () => {
    render(createElement(Button, null, 'Save'));

    expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('aria-busy')).toBe(false);
  });
});

describe('Button appearance', () => {
  const classesOf = (name: string) => screen.getByRole('button', { name }).className;

  it('gives every variant and size its own look and defaults to primary lg', () => {
    render(
      createElement(
        'div',
        null,
        createElement(Button, null, 'default'),
        createElement(Button, { variant: 'primary', size: 'lg' }, 'primary lg'),
        createElement(Button, { variant: 'secondary' }, 'secondary'),
        createElement(Button, { variant: 'ghost' }, 'ghost'),
        createElement(Button, { variant: 'destructive' }, 'destructive'),
        createElement(Button, { size: 'md' }, 'md'),
        createElement(Button, { size: 'sm' }, 'sm')
      )
    );

    expect(classesOf('default')).toBe(classesOf('primary lg'));
    const looks = ['default', 'secondary', 'ghost', 'destructive', 'md', 'sm'].map(classesOf);
    expect(new Set(looks).size).toBe(looks.length);
  });

  it('keeps the leading icon, including the brand mark, out of the accessible name', () => {
    render(
      createElement(
        'div',
        null,
        createElement(Button, { leadingIcon: createElement(Icon, { name: 'google' }) }, 'Sign in'),
        createElement(Button, { leadingIcon: createElement(Icon, { name: 'plus' }) }, 'Create')
      )
    );

    expect(screen.getByRole('button', { name: 'Sign in' }).textContent).toBe('GSign in');
    expect(screen.getByRole('button', { name: 'Create' }).querySelector('svg')).not.toBeNull();
  });

  it('renders navigation as links with the same look, never as buttons', () => {
    render(
      createElement(
        'div',
        null,
        createElement(ButtonLink, { to: '/matches', variant: 'secondary' }, 'Matches'),
        createElement(ButtonAnchor, { href: '/login', variant: 'secondary' }, 'Back'),
        createElement(Button, { variant: 'secondary' }, 'Act')
      )
    );

    const action = screen.getByRole('button', { name: 'Act' });
    for (const [name, href] of [
      ['Matches', '/matches'],
      ['Back', '/login']
    ]) {
      const link = screen.getByRole('link', { name });
      expect(link.getAttribute('href')).toBe(href);
      expect(link.getAttribute('role')).toBeNull();
      expect(link.className).toBe(action.className);
    }
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
