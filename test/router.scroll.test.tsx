/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRouter } from '../src/router';

// The app's own router with a two-page tree: the scroll handling under test is its options.
const scrollTo = vi.fn<(options: ScrollToOptions) => void>();

beforeEach(() => {
  vi.stubGlobal('scrollTo', scrollTo);
  vi.stubGlobal('scrollY', 0);
});

afterEach(() => {
  cleanup();
  scrollTo.mockReset();
  vi.unstubAllGlobals();
});

function userScrollsTo(top: number) {
  vi.stubGlobal('scrollY', top);
  document.dispatchEvent(new Event('scroll'));
}

async function mountRouter() {
  const root = createRootRoute();
  let held: Promise<void> | undefined;
  const page = (path: string, text: string) =>
    createRoute({
      getParentRoute: () => root,
      path,
      loader: { handler: () => held, staleReloadMode: 'blocking' },
      component: () => <p>{text}</p>
    });
  const router = getRouter();
  const history = createMemoryHistory();
  // The app registers its route tree as the router's type; this one stands in for it.
  Reflect.apply(router.update, router, [
    {
      ...router.options,
      history,
      routeTree: root.addChildren([page('/', 'first page'), page('/other', 'second page')])
    }
  ]);
  render(<RouterProvider router={router} />);
  await screen.findByText('first page');

  const go = async (action: () => void, text: string) => {
    await act(async () => action());
    await screen.findByText(text);
  };
  /** A refresh whose response arrives only after `during` has run. */
  const slowRefresh = async (during: () => void) => {
    let respond!: () => void;
    held = new Promise((resolve) => (respond = resolve));
    await act(async () => {
      const done = router.invalidate();
      during();
      respond();
      await done;
    });
    held = undefined;
  };
  return { history, go, slowRefresh };
}

describe('app router scroll position', () => {
  it('stays where the reader left it when a refresh of the same page lands', async () => {
    const { slowRefresh } = await mountRouter();
    userScrollsTo(100);
    scrollTo.mockClear();

    await slowRefresh(() => userScrollsTo(600));

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('still resets for another page and restores on the way back', async () => {
    const { history, go, slowRefresh } = await mountRouter();
    userScrollsTo(100);
    // Scrolled while the refresh was in flight: that is the position to come back to.
    await slowRefresh(() => userScrollsTo(600));
    scrollTo.mockClear();

    await go(() => history.push('/other'), 'second page');
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));

    vi.stubGlobal('scrollY', 0);
    await go(() => history.back(), 'first page');
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ top: 600 }));
  });
});
