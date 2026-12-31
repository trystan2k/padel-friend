/** @vitest-environment jsdom */
import { act, cleanup, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  NotificationCategory,
  NotificationDto,
  NotificationPage
} from '../src/features/notifications/notification-model';
import { I18nextProvider } from 'react-i18next';
import { RefreshStatusProvider } from '../src/components/RefreshStatusProvider';
import { createI18n } from '../src/i18n/config';
import { useNotifications } from '../src/features/notifications/use-notifications';

type ListNotifications = (options: {
  data: {
    category: NotificationCategory;
    cursor?: { createdAt: string; id: string };
    limit: number;
  };
}) => Promise<NotificationPage | undefined>;
type MarkAll = (options: { data: { before: string } }) => Promise<number>;
type MarkOne = (options: { data: { notificationId: string } }) => Promise<string>;

const mocks = vi.hoisted(() => ({
  list: vi.fn<ListNotifications>(),
  markAll: vi.fn<MarkAll>(),
  markOne: vi.fn<MarkOne>()
}));

vi.mock('../src/features/notifications/notifications.functions', () => ({
  listMyNotifications: mocks.list,
  markAllNotificationsRead: mocks.markAll,
  markNotificationRead: mocks.markOne
}));

const cutoff = '2026-10-15T12:00:00.000Z';
const unreadId = '00000000-0000-4000-8000-000000000001';
const readId = '00000000-0000-4000-8000-000000000002';

function notification(
  id: string,
  createdAt = cutoff,
  readAt: string | null = null,
  category: NotificationDto['category'] = 'community'
): NotificationDto {
  return {
    id,
    kind: 'community_invitation',
    category,
    created_at: createdAt,
    read_at: readAt
  };
}

function page(
  items: NotificationDto[],
  unreadCount = items.filter((item) => !item.read_at).length
): NotificationPage {
  return { items, nextCursor: null, unreadCount, asOf: cutoff };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function makeVisible() {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue(page([]));
  mocks.markAll.mockResolvedValue(0);
  mocks.markOne.mockResolvedValue(cutoff);
});

afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('notification freshness', () => {
  it('starts with loader rows and coalesces focus plus visible events into one request', async () => {
    makeVisible();
    const initial = page([notification(unreadId)], 2);
    const { result } = renderHook(() => useNotifications(initial));

    expect(result.current.rows).toEqual(initial.items);
    expect(result.current.unreadCount).toBe(2);
    act(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(1));
    expect(mocks.list).toHaveBeenCalledWith({ data: { category: 'all', limit: 20 } });
  });

  it('turns a missing notification page into an explicit fetch error', async () => {
    mocks.list.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useNotifications(page([]), 'all', true));

    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.loading).toBe(false);
  });

  it('allows at most one trailing refresh for events during an in-flight request', async () => {
    makeVisible();
    const first = deferred<NotificationPage>();
    mocks.list.mockImplementationOnce(() => first.promise);
    const { result } = renderHook(() => useNotifications(page([])));
    await act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(1));
    act(() => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    first.resolve(page([]));

    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    expect(result.current.loading).toBe(false);
  });

  it('flags a silent re-read that failed after an action, without an error banner', async () => {
    mocks.list.mockRejectedValueOnce(new Error('network'));
    const { result } = renderHook(() => useNotifications(page([])), {
      wrapper: ({ children }) => (
        <I18nextProvider i18n={createI18n('en')}>
          <RefreshStatusProvider>{children}</RefreshStatusProvider>
        </I18nextProvider>
      )
    });
    const stale = () => screen.queryByRole('button', { name: 'Try again' });

    await act(() => result.current.refresh({ silent: true }));
    expect(stale()).toBeTruthy();
    expect(result.current.error).toBe(false);
    await act(() => result.current.refresh({ silent: true }));
    expect(stale()).toBeNull();
  });

  it('does not let an older fetch restore unread state after a read mutation', async () => {
    const stale = deferred<NotificationPage>();
    mocks.list
      .mockImplementationOnce(() => stale.promise)
      .mockResolvedValue(page([notification(unreadId, cutoff, cutoff)], 0));
    const { result } = renderHook(() => useNotifications(page([notification(unreadId)], 1)));
    await act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(1));

    await act(async () => result.current.markRead(unreadId));
    stale.resolve(page([notification(unreadId)], 1));

    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.rows[0]?.read_at).toBe(cutoff));
    expect(result.current.unreadCount).toBe(0);
  });

  it('marks only currently-unread rows optimistically and refreshes authoritative count', async () => {
    mocks.list.mockResolvedValue(
      page([notification(unreadId, cutoff, cutoff), notification(readId, cutoff, cutoff)], 4)
    );
    const initial = page([notification(unreadId), notification(readId, cutoff, cutoff)], 5);
    const { result } = renderHook(() => useNotifications(initial));

    await act(async () => result.current.markRead(readId));
    expect(mocks.markOne).not.toHaveBeenCalled();
    await act(async () => result.current.markRead(unreadId));

    expect(mocks.markOne).toHaveBeenCalledTimes(1);
    expect(mocks.markOne).toHaveBeenCalledWith({ data: { notificationId: unreadId } });
    expect(result.current.unreadCount).toBe(4);
    expect(result.current.rows.find((row) => row.id === unreadId)?.read_at).toBe(cutoff);
  });

  it('rolls back its own failed mark-one patch and retains an explicit error when reconciliation fails', async () => {
    mocks.markOne.mockRejectedValue(new Error('mutation failed'));
    mocks.list.mockRejectedValue(new Error('refresh failed'));
    const { result } = renderHook(() => useNotifications(page([notification(unreadId)], 1)));

    await act(async () => result.current.markRead(unreadId));
    await waitFor(() => expect(result.current.error).toBe(true));

    expect(result.current.rows[0]?.read_at).toBeNull();
    expect(result.current.unreadCount).toBe(1);
    expect(result.current.mutationError).toBe(true);

    mocks.list.mockResolvedValue(page([notification(unreadId)], 1));
    await act(async () => result.current.refresh());
    await waitFor(() => expect(result.current.error).toBe(false));
    expect(result.current.mutationError).toBe(true);
  });

  it('loads the latest category after mark-read finishes and discards its old-category refresh', async () => {
    const mutation = deferred<string>();
    const matchesRow = notification(readId, cutoff, null, 'matches');
    mocks.markOne.mockReturnValue(mutation.promise);
    mocks.list.mockImplementation(async ({ data }) =>
      data.category === 'matches' ? page([matchesRow]) : page([notification(unreadId)])
    );
    const initial = page([notification(unreadId)]);
    const { result, rerender } = renderHook(
      ({ category }: { category: NotificationCategory }) => useNotifications(initial, category),
      { initialProps: { category: 'community' as NotificationCategory } }
    );

    act(() => {
      void result.current.markRead(unreadId);
    });
    await waitFor(() => expect(mocks.markOne).toHaveBeenCalledTimes(1));
    rerender({ category: 'matches' });
    expect(result.current.rows).toEqual([]);

    await act(async () => {
      mutation.resolve(cutoff);
      await mutation.promise;
    });

    await waitFor(() => expect(result.current.rows).toEqual([matchesRow]));
    expect(mocks.list).toHaveBeenCalledWith({ data: { category: 'matches', limit: 20 } });
    expect(result.current.loading).toBe(false);
  });

  it('loads the latest category after mark-all finishes without leaving the feed empty', async () => {
    const mutation = deferred<number>();
    const matchesRow = notification(readId, cutoff, null, 'matches');
    mocks.markAll.mockReturnValue(mutation.promise);
    mocks.list.mockImplementation(async ({ data }) =>
      data.category === 'matches' ? page([matchesRow]) : page([notification(unreadId)])
    );
    const initial = page([notification(unreadId)]);
    const { result, rerender } = renderHook(
      ({ category }: { category: NotificationCategory }) => useNotifications(initial, category),
      { initialProps: { category: 'community' as NotificationCategory } }
    );

    act(() => {
      void result.current.markAll();
    });
    await waitFor(() => expect(mocks.markAll).toHaveBeenCalledTimes(1));
    rerender({ category: 'matches' });
    expect(result.current.rows).toEqual([]);

    await act(async () => {
      mutation.resolve(1);
      await mutation.promise;
    });

    await waitFor(() => expect(result.current.rows).toEqual([matchesRow]));
    expect(mocks.list).toHaveBeenCalledWith({ data: { category: 'matches', limit: 20 } });
    expect(result.current.loading).toBe(false);
  });

  it('shows mark-all failure after a category change without overwriting the new feed', async () => {
    const mutation = deferred<number>();
    const matchesRow = notification(readId, cutoff, null, 'matches');
    mocks.markAll.mockReturnValue(mutation.promise);
    mocks.list.mockImplementation(async ({ data }) =>
      data.category === 'matches' ? page([matchesRow]) : page([notification(unreadId)])
    );
    const initial = page([notification(unreadId)]);
    const { result, rerender } = renderHook(
      ({ category }: { category: NotificationCategory }) => useNotifications(initial, category),
      { initialProps: { category: 'community' as NotificationCategory } }
    );

    act(() => {
      void result.current.markAll();
    });
    await waitFor(() => expect(mocks.markAll).toHaveBeenCalledTimes(1));
    rerender({ category: 'matches' });

    await act(async () => {
      mutation.reject(new Error('mark-all failed'));
      await mutation.promise.catch(() => undefined);
    });

    await waitFor(() => expect(result.current.rows).toEqual([matchesRow]));
    expect(result.current.mutationError).toBe(true);
    expect(result.current.loading).toBe(false);
  });

  it('uses the last successful cutoff for mark-all and keeps newer notifications unread', async () => {
    const newer = '2026-10-15T12:00:01.000Z';
    const initial = page([notification(unreadId), notification(readId, newer)], 6);
    mocks.list.mockResolvedValue(
      page([notification(unreadId, cutoff, cutoff), notification(readId, newer)], 5)
    );
    const { result } = renderHook(() => useNotifications(initial));

    await act(async () => result.current.markAll());

    expect(mocks.markAll).toHaveBeenCalledWith({ data: { before: cutoff } });
    expect(result.current.unreadCount).toBe(5);
    expect(result.current.rows.find((row) => row.id === readId)?.read_at).toBeNull();
  });

  it('blocks mutations offline and removes lifecycle listeners on unmount', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const { result, unmount } = renderHook(() =>
      useNotifications(page([notification(unreadId)], 1))
    );
    await waitFor(() => expect(result.current.online).toBe(false));

    await act(async () => result.current.markRead(unreadId));
    expect(mocks.markOne).not.toHaveBeenCalled();
    unmount();
    await act(() => window.dispatchEvent(new Event('focus')));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.list).not.toHaveBeenCalled();
  });

  describe('background convergence', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      makeVisible();
    });
    afterEach(() => vi.useRealTimers());

    const comeBack = () =>
      act(async () => {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
      });

    it('merges new rows and the unread count on return without a loading flash', async () => {
      const newerId = '00000000-0000-4000-8000-000000000003';
      const newer = '2026-10-15T12:00:05.000Z';
      mocks.list.mockResolvedValue(page([notification(newerId, newer), notification(unreadId)], 2));
      const { result } = renderHook(() => useNotifications(page([notification(unreadId)], 1)));

      await comeBack();

      expect(mocks.list).toHaveBeenCalledTimes(1);
      expect(result.current.rows.map((row) => row.id)).toEqual([newerId, unreadId]);
      expect(result.current.unreadCount).toBe(2);
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe(false);
    });

    it('keeps already loaded older pages and stays silent when a background read fails', async () => {
      const olderId = '00000000-0000-4000-8000-000000000004';
      const older = '2026-10-14T12:00:00.000Z';
      const initial = {
        ...page([notification(unreadId), notification(olderId, older)], 1),
        nextCursor: { sequence: 9, createdAt: cutoff, id: unreadId }
      };
      mocks.list.mockRejectedValueOnce(new Error('network')).mockResolvedValue({
        ...page([notification(unreadId, cutoff, cutoff)], 0),
        nextCursor: { sequence: 9, createdAt: cutoff, id: unreadId }
      });
      const { result } = renderHook(() => useNotifications(initial));

      await comeBack();
      expect(result.current.error).toBe(false);
      expect(result.current.rows).toHaveLength(2);

      await comeBack();
      expect(result.current.rows.map((row) => row.id)).toEqual([unreadId, olderId]);
      expect(result.current.rows[0]?.read_at).toBe(cutoff);
      expect(result.current.unreadCount).toBe(0);
    });

    it('keeps loaded rows sharing the boundary timestamp when the first page refreshes', async () => {
      const [a, b, c] = [unreadId, readId, '00000000-0000-4000-8000-000000000005'];
      const initial = {
        ...page([notification(a), notification(b), notification(c)], 3),
        nextCursor: { sequence: 9, createdAt: cutoff, id: c }
      };
      mocks.list.mockResolvedValue({
        ...page([notification(a), notification(b, cutoff, cutoff)], 1),
        nextCursor: { sequence: 9, createdAt: cutoff, id: b }
      });
      const { result } = renderHook(() => useNotifications(initial));

      await comeBack();

      expect(result.current.rows.map((row) => row.id)).toEqual([a, b, c]);
      expect(result.current.rows[1]?.read_at).toBe(cutoff);
      expect(result.current.cursor).toEqual(initial.nextCursor);
    });

    it('walks the cursors when a burst outgrows one page and keeps older rows reachable', async () => {
      const [o1, o2, n1, n2, n3] = [
        '00000000-0000-4000-8000-000000000101',
        '00000000-0000-4000-8000-000000000102',
        '00000000-0000-4000-8000-000000000103',
        '00000000-0000-4000-8000-000000000104',
        '00000000-0000-4000-8000-000000000105'
      ] as [string, string, string, string, string];
      const oldCursor = { sequence: 2, createdAt: cutoff, id: o2 };
      const newestCursor = { sequence: 4, createdAt: cutoff, id: n2 };
      const initial = {
        ...page([notification(o1), notification(o2)], 2),
        nextCursor: oldCursor
      };
      mocks.list.mockImplementation(({ data }) =>
        Promise.resolve(
          data.cursor
            ? {
                ...page([notification(n3), notification(o1)], 3),
                nextCursor: { sequence: 3, createdAt: cutoff, id: o1 }
              }
            : { ...page([notification(n1), notification(n2)], 4), nextCursor: newestCursor }
        )
      );
      const { result } = renderHook(() => useNotifications(initial));

      await comeBack();

      expect(mocks.list).toHaveBeenCalledTimes(2);
      expect(mocks.list).toHaveBeenLastCalledWith({
        data: { category: 'all', cursor: newestCursor, limit: 20 }
      });
      expect(result.current.rows.map((row) => row.id)).toEqual([n1, n2, n3, o1, o2]);
      expect(result.current.cursor).toEqual(oldCursor);
    });

    it('restarts pagination from the authoritative prefix when a burst never reaches loaded rows', async () => {
      const o1 = '00000000-0000-4000-8000-000000000201';
      const n1 = '00000000-0000-4000-8000-000000000202';
      const newCursor = { sequence: 7, createdAt: cutoff, id: n1 };
      mocks.list.mockResolvedValue({ ...page([notification(n1)], 1), nextCursor: newCursor });
      const initial = {
        ...page([notification(o1)], 1),
        nextCursor: { sequence: 1, createdAt: cutoff, id: o1 }
      };
      const { result } = renderHook(() => useNotifications(initial));

      await comeBack();

      expect(result.current.rows.map((row) => row.id)).toEqual([n1]);
      expect(result.current.cursor).toEqual(newCursor);
    });
  });
});
