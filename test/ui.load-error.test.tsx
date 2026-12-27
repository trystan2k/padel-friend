// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoadError } from '../src/components/ui/LoadError/LoadError';
import { createI18n } from '../src/i18n/config';

afterEach(cleanup);

function renderError(props: Parameters<typeof LoadError>[0]) {
  const i18n = createI18n('en');
  return render(
    <I18nextProvider i18n={i18n}>
      <LoadError {...props} />
    </I18nextProvider>
  );
}

const retryButton = () => screen.getByRole('button', { name: 'Try again' });

describe('LoadError', () => {
  it('shows the default copy and focuses the heading on first load', async () => {
    renderError({ onRetry: () => {} });
    const heading = screen.getByRole('heading', { name: "This didn't load" });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText('Nothing was lost. Check your connection and try again.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is an alert with its own copy after an action, without moving focus', async () => {
    renderError({
      onRetry: () => {},
      afterAction: true,
      title: "Requests didn't load",
      body: 'Nobody lost their turn.'
    });
    expect(screen.getByRole('alert').textContent).toContain("Requests didn't load");
    expect(screen.getByText('Nobody lost their turn.')).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
  });

  it('runs one retry at a time, keeps focus and announces a repeated failure', async () => {
    const user = userEvent.setup();
    let reject = () => {};
    const onRetry = vi.fn<() => Promise<void>>(
      () =>
        new Promise<void>((_, fail) => {
          reject = () => fail(new Error('offline'));
        })
    );
    renderError({ onRetry });
    await user.click(retryButton());
    await user.click(retryButton());
    await user.keyboard('{Enter}');
    expect(onRetry).toHaveBeenCalledOnce();
    expect(retryButton().getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(retryButton());
    expect(document.querySelector('output')!.textContent).toBe('');

    await act(async () => reject());
    expect(document.querySelector('output')!.textContent).toBe("This didn't load");
    expect(retryButton().getAttribute('aria-busy')).toBeNull();
    expect(document.activeElement).toBe(retryButton());

    await user.click(retryButton());
    expect(document.querySelector('output')!.textContent).toBe('');
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
});
