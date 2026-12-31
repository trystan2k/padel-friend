/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RefreshStatusProvider } from '../src/components/RefreshStatusProvider';
import { rereadMounted } from '../src/lib/authoritative-refresh';
import { refreshRoute } from '../src/lib/refresh-route';
import {
  awaitNewerRead,
  forgetAwaitedReads,
  useAwaitingRead
} from '../src/features/matches/awaiting-result-read';
import { SkipLink } from '../src/components/SkipLink';
import { useAuthoritativeRefresh } from '../src/lib/use-authoritative-refresh';
import { createI18n } from '../src/i18n/config';

afterEach(() => {
  cleanup();
});

function Reader({ scope, read }: { scope: string; read: () => Promise<void> }) {
  useAuthoritativeRefresh({ scope, refresh: read });
  return <button type="button">{scope}</button>;
}

describe('release accessibility', () => {
  it.each(['en', 'pt-BR', 'es'] as const)(
    'names and operates the content bypass in %s',
    async (locale) => {
      const user = userEvent.setup();
      render(
        <I18nextProvider i18n={createI18n(locale)}>
          <SkipLink />
          <button type="button">Navigation</button>
          <div id="main-content" tabIndex={-1}>
            <main>
              <h1>Content</h1>
              <button type="button">Action</button>
            </main>
          </div>
        </I18nextProvider>
      );
      await user.tab();
      const link = screen.getByRole('link', {
        name: createI18n(locale).t('accessibility.skipToContent')
      });
      expect(document.activeElement).toBe(link);
      await user.keyboard('{Enter}');
      expect(document.activeElement?.id).toBe('main-content');
      await user.tab();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Action' }));
    }
  );

  it('announces failure once across readers and repeated reads, clears on recovery, preserves focus', async () => {
    const read = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('NETWORK'));
    const i18n = createI18n('en');
    const ui = (mounted: boolean) => (
      <I18nextProvider i18n={i18n}>
        <RefreshStatusProvider>
          {mounted && (
            <>
              <Reader scope="match" read={read} />
              <Reader scope="badge" read={read} />
            </>
          )}
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    const { rerender } = render(ui(true));
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    const button = screen.getByRole('button', { name: 'match' });
    button.focus();
    await act(async () => rereadMounted());
    expect(status.textContent).toBe(i18n.t('accessibility.stale'));
    expect(document.activeElement).toBe(button);
    const changes = vi.fn<MutationCallback>();
    const observer = new MutationObserver(changes);
    observer.observe(status, { subtree: true, childList: true, characterData: true });
    await act(async () => rereadMounted());
    expect(changes).not.toHaveBeenCalled();
    read.mockResolvedValue();
    await act(async () => rereadMounted());
    expect(status.textContent).toBe('');
    expect(document.activeElement).toBe(button);
    observer.disconnect();
    rerender(ui(false));
    expect(status.textContent).toBe('');
  });

  it('flags a failed re-read after a command until a later route read succeeds', async () => {
    const invalidate = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('NETWORK'));
    function RouteReader() {
      useAuthoritativeRefresh({ scope: 'match', route: true, refresh: async () => undefined });
      return null;
    }
    const i18n = createI18n('en');
    render(
      <I18nextProvider i18n={i18n}>
        <RefreshStatusProvider>
          <RouteReader />
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    await act(() => refreshRoute({ invalidate }).catch(() => undefined));
    expect(screen.getByRole('status').textContent).toBe(i18n.t('accessibility.stale'));

    invalidate.mockResolvedValue();
    await act(() => refreshRoute({ invalidate }));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('flags actions held for a newer read, and clears once it lands', async () => {
    function Held({ asOf }: { asOf: string }) {
      return (
        <button type="button" disabled={useAwaitingRead('event', asOf)}>
          Held
        </button>
      );
    }
    const i18n = createI18n('en');
    const ui = (asOf: string) => (
      <I18nextProvider i18n={i18n}>
        <RefreshStatusProvider>
          <Held asOf={asOf} />
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    const { rerender } = render(ui('2026-10-01T10:00:00Z'));
    act(() => awaitNewerRead({ event_id: 'event', as_of: '2026-10-01T10:00:00Z' }));
    expect(screen.getByRole('status').textContent).toBe(i18n.t('accessibility.stale'));
    rerender(ui('2026-10-01T10:00:05Z'));
    expect(screen.getByRole('status').textContent).toBe('');
    forgetAwaitedReads();
  });

  it('retires failed readers on scope replacement and unmount', async () => {
    const read = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('NETWORK'));
    const ui = (scope: string | null) => (
      <I18nextProvider i18n={createI18n('es')}>
        <RefreshStatusProvider>
          {scope && <Reader scope={scope} read={read} />}
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    const { rerender } = render(ui('old-account'));
    await act(async () => rereadMounted());
    expect(screen.getByRole('status').textContent).not.toBe('');
    rerender(ui('new-account'));
    expect(screen.getByRole('status').textContent).toBe('');
    await act(async () => rereadMounted());
    expect(screen.getByRole('status').textContent).not.toBe('');
    rerender(ui(null));
    expect(screen.getByRole('status').textContent).toBe('');
  });
});
