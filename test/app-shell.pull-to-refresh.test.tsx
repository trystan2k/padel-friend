/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RefreshStatusProvider, useOwnRetry } from '../src/components/RefreshStatusProvider';
import { TopBar } from '../src/components/ui/TopBar/TopBar';
import { PullToRefresh } from '../src/features/app-shell/PullToRefresh';
import { createI18n } from '../src/i18n/config';
import { holdPageReread, isPageRereadHeld, SKIPPED } from '../src/lib/authoritative-refresh';
import { useHoldPageReread } from '../src/lib/page-reread';
import { useAuthoritativeRefresh } from '../src/lib/use-authoritative-refresh';

vi.mock('@tanstack/react-router', () => ({ Link: () => null }));

const i18n = createI18n('en');
const read = vi.fn<() => Promise<unknown>>();

function installed(standalone: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: standalone }));
}

function Reader() {
  useAuthoritativeRefresh({ scope: 'page', refresh: read });
  return null;
}

function Held({ active }: { active: boolean }) {
  useHoldPageReread(active);
  return null;
}

function renderPage(body?: React.ReactNode) {
  return render(
    <I18nextProvider i18n={i18n}>
      <RefreshStatusProvider>
        <main>
          <TopBar title="Match" />
          <p>Content</p>
          {body}
        </main>
        <Reader />
        <PullToRefresh />
      </RefreshStatusProvider>
    </I18nextProvider>
  );
}

const at = (clientY: number, clientX = 100) => ({ touches: [{ clientX, clientY }] });

async function drag(target: Element, to: { y: number; x?: number }, release = true) {
  fireEvent.touchStart(target, at(100));
  fireEvent.touchMove(target, at(100 + to.y, 100 + (to.x ?? 0)));
  if (release) await act(async () => void fireEvent.touchEnd(target));
}

const indicator = () => document.querySelector('[data-pull-state]');
const content = () => screen.getByText('Content');

beforeEach(() => {
  read.mockReset().mockResolvedValue(undefined);
  installed(true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('pull to refresh in the installed app', () => {
  it('walks through pull, release and refreshing, below the header, and announces it', async () => {
    let finish!: () => void;
    read.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    renderPage();

    await drag(content(), { y: 30 }, false);
    expect(indicator()?.textContent).toBe('Pull to refresh');
    expect(indicator()?.previousElementSibling?.tagName).toBe('HEADER');
    fireEvent.touchMove(content(), at(200));
    expect(indicator()?.textContent).toBe('Release to refresh');
    await act(async () => void fireEvent.touchEnd(content()));
    expect(indicator()?.textContent).toBe('Refreshing…');
    expect(screen.getByRole('status').textContent).toBe('Refreshing…');
    expect(read).toHaveBeenCalledTimes(1);

    // A second pull during the read does nothing.
    await drag(content(), { y: 100 });
    expect(read).toHaveBeenCalledTimes(1);

    await act(async () => finish());
    expect(indicator()).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Page updated.');
  });

  it('reads nothing when let go before the release point', async () => {
    renderPage();
    await drag(content(), { y: 40 });
    expect(indicator()).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it('leaves a browser tab to its own gesture', async () => {
    installed(false);
    renderPage();
    await drag(content(), { y: 100 });
    expect(read).not.toHaveBeenCalled();
    expect(document.documentElement.style.overscrollBehaviorY).toBe('');
  });

  it('starts only from the top of the page', async () => {
    renderPage();
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(40);
    await drag(content(), { y: 100 });
    expect(read).not.toHaveBeenCalled();
  });

  it('stops the iOS bounce from the first downward move, not a tap or a sideways drag', () => {
    renderPage();
    const moveBy = (x: number, y: number) => {
      fireEvent.touchStart(content(), at(100));
      // False when the move's default was prevented.
      return !fireEvent.touchMove(content(), at(100 + y, 100 + x));
    };
    expect(moveBy(0, 2)).toBe(true);
    expect(moveBy(0, 0)).toBe(false);
    expect(moveBy(3, 2)).toBe(false);
    expect(moveBy(0, -2)).toBe(false);
  });

  it('leaves sideways drags, upward drags and a second finger alone', async () => {
    renderPage();
    await drag(content(), { y: 90, x: 200 });
    await drag(content(), { y: -100 });
    fireEvent.touchStart(content(), { touches: [at(100).touches[0], at(120).touches[0]] });
    fireEvent.touchMove(content(), at(250));
    await act(async () => void fireEvent.touchEnd(content()));
    expect(read).not.toHaveBeenCalled();
  });

  it('leaves dialogs and scrolled containers alone', async () => {
    renderPage(<div data-testid="scroller">rows</div>);
    const scroller = screen.getByTestId('scroller');
    Object.defineProperty(scroller, 'scrollTop', { value: 12 });
    await drag(scroller, { y: 100 });
    expect(read).not.toHaveBeenCalled();

    const sheet = document.body.appendChild(document.createElement('div'));
    sheet.setAttribute('role', 'dialog');
    await drag(content(), { y: 100 });
    expect(read).not.toHaveBeenCalled();
    sheet.remove();
  });

  it('says the page may be out of date when pulled offline, until the connection returns', async () => {
    renderPage();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await drag(content(), { y: 100 });
    expect(read).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('Updates may be out of date.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();

    online.mockReturnValue(true);
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

describe('stale notice', () => {
  const comeBack = () => act(async () => void window.dispatchEvent(new Event('focus')));

  it('offers a retry below the header that reads again, in a browser tab too', async () => {
    installed(false);
    const user = userEvent.setup();
    read.mockRejectedValueOnce(new Error('NETWORK')).mockRejectedValueOnce(new Error('NETWORK'));
    renderPage();
    await comeBack();

    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(document.querySelector('header')?.nextElementSibling?.contains(retry)).toBe(true);
    await user.click(retry);
    expect(read).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(read).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  const held = 'To keep what’s on this page, it wasn’t refreshed.';

  it('says that a held page could not be read, on retry', async () => {
    read.mockRejectedValueOnce(new Error('NETWORK')).mockResolvedValue(SKIPPED);
    renderPage();
    await comeBack();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(read).toHaveBeenCalledTimes(2);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(held));
    expect(retry.parentElement?.textContent).toContain(held);
  });

  it('says that a held page could not be read, on pull', async () => {
    read.mockResolvedValue(SKIPPED);
    renderPage();
    await drag(content(), { y: 100 });
    expect(screen.getByRole('status').textContent).toBe(held);
    // Said once by the live region and shown once, with nothing to press.
    expect(screen.getAllByText(held)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('does not say a page was kept when the retry after a held pull fails', async () => {
    read.mockRejectedValueOnce(new Error('NETWORK')).mockResolvedValue(SKIPPED);
    renderPage();
    await comeBack();
    await drag(content(), { y: 100 });
    expect(screen.getByRole('status').textContent).toBe(held);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('Updates may be out of date.')
    );
    expect(screen.queryByText(held)).toBeNull();
  });

  it('lets a later failure be announced after a held pull', async () => {
    read.mockResolvedValueOnce(SKIPPED).mockRejectedValue(new Error('NETWORK'));
    renderPage();
    await drag(content(), { y: 100 });
    await comeBack();
    expect(screen.getByRole('status').textContent).toBe('Updates may be out of date.');
  });

  it('claims no success for a pull whose read failed', async () => {
    read.mockRejectedValue(new Error('NETWORK'));
    renderPage();
    await drag(content(), { y: 100 });
    expect(screen.getByRole('status').textContent).toBe('Updates may be out of date.');
  });

  it('keeps the retry focused and busy while reading, and says a repeated failure', async () => {
    let fail!: () => void;
    read.mockRejectedValueOnce(new Error('NETWORK'));
    renderPage();
    await comeBack();
    read.mockImplementation(
      () => new Promise((_, reject) => (fail = () => reject(new Error('NETWORK'))))
    );
    const retry = screen.getByRole('button', { name: 'Try again' });
    await userEvent.setup().click(retry);
    expect(retry.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(retry);
    expect(screen.getByRole('status').textContent).toBe('Refreshing…');
    await act(async () => fail());
    await waitFor(() => expect(retry.getAttribute('aria-busy')).toBeNull());
    expect(screen.getByRole('status').textContent).toBe('Updates may be out of date.');
    expect(document.activeElement).toBe(retry);
  });

  it('leaves the notice out of a headerless screen that has its own retry', async () => {
    read.mockRejectedValue(new Error('NETWORK'));
    function ErrorScreen() {
      useOwnRetry();
      return <p>failed screen</p>;
    }
    render(
      <I18nextProvider i18n={i18n}>
        <RefreshStatusProvider>
          <ErrorScreen />
          <Reader />
          <PullToRefresh />
        </RefreshStatusProvider>
      </I18nextProvider>
    );
    await comeBack();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    // The pull still shows, below the floating controls like the notice.
    read.mockImplementation(() => new Promise(() => undefined));
    await drag(screen.getByText('failed screen'), { y: 100 }, false);
    expect(indicator()?.textContent).toBe('Release to refresh');
    expect(indicator()?.parentElement?.className).toBeTruthy();
  });
});

describe('page re-read hold', () => {
  it('lasts while any holder is active', () => {
    const release = holdPageReread();
    const view = render(<Held active />);
    release();
    expect(isPageRereadHeld()).toBe(true);
    view.rerender(<Held active={false} />);
    expect(isPageRereadHeld()).toBe(false);
  });
});
