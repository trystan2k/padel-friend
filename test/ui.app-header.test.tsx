// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import { PageNotice, RefreshStatusProvider } from '../src/components/RefreshStatusProvider';
import { createI18n } from '../src/i18n/config';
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

  it('takes a page notice from anywhere on the page right below it', () => {
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <RefreshStatusProvider>
          <PageNotice>
            <p>Could not open</p>
          </PageNotice>
          <main>
            <AppHeader brand="Padel Friend" actions={<a href="/notifications">Alerts</a>} />
          </main>
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    const below = screen.getByRole('banner').nextElementSibling;
    expect(below?.contains(screen.getByText('Could not open'))).toBe(true);
  });
});
