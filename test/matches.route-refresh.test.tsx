/** @vitest-environment jsdom */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invalidate: vi.fn<() => Promise<void>>(),
  hasChild: false,
  settled: undefined as string | undefined,
  detailProps: undefined as { onRetry?: () => void | Promise<void> } | undefined,
  navigate: vi.fn<() => Promise<void>>(),
  recordProps: undefined as
    | {
        event: { event_id: string; as_of: string } | null;
        onSent: () => Promise<void>;
        onReload: () => void | Promise<void>;
      }
    | undefined,
  recordMounts: 0,
  event: null as { event_id: string; as_of: string } | null,
  repairRefresh: undefined as (() => void | Promise<void>) | undefined
}));
vi.mock('@tanstack/react-router', async (original) => {
  const actual = await original<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    useRouter: () => ({ invalidate: mocks.invalidate, navigate: mocks.navigate }),
    Outlet: () => null,
    useChildMatches: () => mocks.hasChild,
    useRouterState: () => mocks.settled,
    createFileRoute: () => (options: object) => ({
      options,
      useLoaderData: () => ({
        event: mocks.event,
        failed: false,
        corrections: { amendments: [] },
        result: { status: 'ok', value: {} }
      }),
      useParams: () => ({ communityId: 'community' }),
      useSearch: () => ({}),
      useRouteContext: () => null
    })
  };
});
vi.mock('../src/features/matches/MatchDetailPage', () => ({
  MatchDetailPage: (props: { onRetry?: () => void | Promise<void> }) => {
    mocks.detailProps = props;
    return null;
  }
}));
vi.mock('../src/features/matches/RecordMatchResultPage', async () => {
  const { useEffect } = await import('react');
  return {
    RecordMatchResultPage: (props: NonNullable<typeof mocks.recordProps>) => {
      mocks.recordProps = props;
      useEffect(() => {
        mocks.recordMounts += 1;
      }, []);
      return null;
    }
  };
});
vi.mock('../src/features/result-repairs/ResultRepairDiagnostics', () => ({
  ResultRepairDiagnostics: (props: { onRefresh: () => void | Promise<void> }) => {
    mocks.repairRefresh = props.onRefresh;
    return null;
  }
}));
import { Route } from '../src/routes/_protected.matches.$eventId';
import { Route as RecordRoute } from '../src/routes/_protected.matches.$eventId.record';
import { Route as CommunityRepairs } from '../src/routes/_protected.community.$communityId.repairs';
import { Route as PlatformRepairs } from '../src/routes/_protected.platform-admin.result-repairs';

afterEach(() => {
  cleanup();
  mocks.invalidate.mockReset();
  mocks.navigate.mockReset();
  mocks.event = null;
  mocks.recordMounts = 0;
  mocks.hasChild = false;
  mocks.settled = undefined;
});

function mountRoute() {
  const Component = Route.options.component;
  if (!Component) throw new Error('route component missing');
  render(<Component />);
  const onRetry = mocks.detailProps?.onRetry;
  if (!onRetry) throw new Error('onRetry not passed');
  return onRetry;
}

describe('match detail route refresh seam', () => {
  it('hands the pending invalidation to the result freshness loop', async () => {
    let settle!: () => void;
    const slow = new Promise<void>((resolve) => (settle = resolve));
    mocks.invalidate.mockReturnValue(slow);

    const pending = mountRoute()();

    expect(mocks.invalidate).toHaveBeenCalledWith({ sync: true });
    let done = false;
    void Promise.resolve(pending).then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    settle();
    await slow;
  });

  it('renders a child page while a settled dispute is still in history', () => {
    mocks.hasChild = true;
    mocks.settled = 'void';
    const Component = Route.options.component!;
    expect(() => render(<Component />)).not.toThrow();
  });

  it('propagates a failed invalidation instead of reporting instant success', async () => {
    mocks.invalidate.mockRejectedValue(new Error('reload failed'));

    await expect(Promise.resolve(mountRoute()())).rejects.toThrow('reload failed');
  });
});

describe('record route refresh seam', () => {
  it('waits for the data before it opens the match, and on a reload', async () => {
    mocks.invalidate.mockResolvedValue();
    const Component = RecordRoute.options.component;
    if (!Component) throw new Error('route component missing');
    render(<Component />);

    await mocks.recordProps!.onSent();
    await mocks.recordProps!.onReload();

    expect(mocks.invalidate.mock.calls).toEqual([[{ sync: true }], [{ sync: true }]]);
  });

  it('keeps the page sent from as it was until the match opens', async () => {
    mocks.event = { event_id: 'event', as_of: 'before' };
    const Component = RecordRoute.options.component!;
    const view = render(<Component />);
    let open!: () => void;
    mocks.navigate.mockReturnValue(new Promise<void>((resolve) => (open = resolve)));
    mocks.invalidate.mockImplementation(async () => {
      mocks.event = { event_id: 'event', as_of: 'after' };
      view.rerender(<Component />);
    });

    let sent!: Promise<void>;
    await act(async () => {
      sent = mocks.recordProps!.onSent();
    });
    expect(mocks.navigate).toHaveBeenCalled();
    view.rerender(<Component />);
    expect(mocks.recordProps!.event!.as_of).toBe('before');
    expect(mocks.recordMounts).toBe(1);

    await act(async () => {
      open();
      await sent;
    });
    expect(mocks.recordProps!.event!.as_of).toBe('after');
  });

  it('opens the match although the read after sending fails', async () => {
    mocks.event = { event_id: 'event', as_of: 'before' };
    mocks.invalidate.mockRejectedValue(new Error('slow'));
    const Component = RecordRoute.options.component!;
    render(<Component />);

    await act(() => mocks.recordProps!.onSent());

    expect(mocks.navigate).toHaveBeenCalled();
  });
});

describe('repair routes refresh seam', () => {
  it.each([
    ['community', CommunityRepairs],
    ['platform', PlatformRepairs]
  ])('waits for the data on the %s queue', async (_, route) => {
    mocks.invalidate.mockResolvedValue();
    const Component = route.options.component!;
    render(<Component />);

    await mocks.repairRefresh!();

    expect(mocks.invalidate).toHaveBeenCalledWith({ sync: true });
  });
});
