/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepPageOnLostRead, noteLostRequest } from '../src/lib/keep-page-on-lost-read';
import { refreshRoute } from '../src/lib/refresh-route';

afterEach(cleanup);

const load = vi.fn<() => Promise<string>>();

async function page() {
  const route = createRootRoute({
    loader: () => load(),
    component: () => <p>{route.useLoaderData()}</p>,
    errorComponent: () => <p>error screen</p>
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory() });
  keepPageOnLostRead(router);
  render(<RouterProvider router={router} />);
  await screen.findByText('first');
  return router;
}

describe('a re-read of the page', () => {
  it('that gets no response keeps what is shown and reports the failure', async () => {
    load.mockResolvedValueOnce('first').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const router = await page();
    let failed: unknown;
    await act(async () => {
      await refreshRoute(router).catch((error: unknown) => (failed = error));
    });
    expect(failed).toBeInstanceOf(Error);
    expect(screen.getByText('first')).toBeTruthy();

    load.mockResolvedValueOnce('second');
    await act(async () => refreshRoute(router));
    expect(screen.getByText('second')).toBeTruthy();
  });

  it('keeps what is shown also when the loader turns the lost request into a result', async () => {
    load.mockResolvedValueOnce('first').mockImplementationOnce(async () => {
      noteLostRequest();
      return 'could not load';
    });
    const router = await page();
    await act(async () => {
      await refreshRoute(router).catch(() => undefined);
    });
    expect(screen.getByText('first')).toBeTruthy();
  });

  it('that the server refuses still replaces the page', async () => {
    load.mockResolvedValueOnce('first').mockRejectedValueOnce(new Error('FORBIDDEN'));
    const router = await page();
    await act(async () => {
      await refreshRoute(router).catch(() => undefined);
    });
    expect(screen.getByText('error screen')).toBeTruthy();
  });
});
