// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AppHeader } from '../src/components/ui/AppHeader/AppHeader';

afterEach(cleanup);

describe('AppHeader', () => {
  it('is a header landmark with the wordmark beside a decorative logo', () => {
    render(<AppHeader brand="Padel Friend" />);
    const wordmark = screen.getByText('Padel Friend');
    expect(screen.getByRole('banner').contains(wordmark)).toBe(true);
    const logo = wordmark.previousElementSibling;
    expect(logo?.getAttribute('alt')).toBe('');
    expect(logo?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('ends the signed-in row with the actions, and then needs no room for floating controls', () => {
    const { rerender } = render(<AppHeader brand="Padel Friend" />);
    const guest = screen.getByText('Padel Friend').parentElement?.className;
    rerender(<AppHeader brand="Padel Friend" actions={<a href="/notifications">Alerts</a>} />);
    const link = screen.getByRole('link', { name: 'Alerts' });
    expect(screen.getByRole('banner').lastElementChild?.contains(link)).toBe(true);
    expect(screen.getByText('Padel Friend').parentElement?.className).not.toBe(guest);
  });

  it('can render without a landmark for pages that provide their own', () => {
    render(<AppHeader as="div" brand="Padel Friend" />);
    expect(screen.queryByRole('banner')).toBeNull();
  });
});
