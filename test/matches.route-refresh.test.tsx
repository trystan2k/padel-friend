/** @vitest-environment jsdom */
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetAwaitedReads } from '../src/features/matches/awaiting-result-read';
import { MatchResultCorrections } from '../src/features/matches/MatchResultCorrections';
import { parseResultProposals } from '../src/features/matches/match-result-model';
import { createI18n } from '../src/i18n/config';
import { makeMatchDetail } from './helpers/match-fixtures';
import { resultIds, resultProposal } from './helpers/match-result-fixtures';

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
    Link: ({ children, disabled }: { children: ReactNode; disabled?: boolean }) => (
      <a href="/matches" aria-disabled={disabled || undefined}>
        {children}
      </a>
    ),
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

const confirmed = parseResultProposals([
  {
    ...resultProposal,
    status: 'confirmed',
    confirmation: {
      confirmation_id: resultIds[3],
      source: 'AUTO_48H',
      confirmed_at: '2026-10-03T12:00:00Z',
      effective_at: '2026-10-03T12:00:00Z',
      actor_id: null
    },
    version_timeline: [
      { ...resultProposal.version_timeline[0], status: 'confirmed', confirmation_id: resultIds[3] }
    ]
  }
])![0]!;

afterEach(() => {
  cleanup();
  forgetAwaitedReads();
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

  it('holds the actions of the match it opens until that is read again', async () => {
    mocks.event = { event_id: 'sent-event', as_of: '2026-10-05T00:00:00Z' };
    mocks.invalidate.mockRejectedValue(new Error('slow'));
    const Component = RecordRoute.options.component!;
    render(<Component />);
    await act(() => mocks.recordProps!.onSent());
    cleanup();

    const match = (asOf: string) => (
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultCorrections
          event={makeMatchDetail({ event_id: 'sent-event', as_of: asOf })}
          proposals={[confirmed]}
          corrections={{
            amendments: [],
            resolutions: [],
            amendmentsError: false,
            isAdmin: true,
            callerId: resultIds[3]
          }}
          onRefresh={() => undefined}
        />
      </I18nextProvider>
    );
    // The match page may still hold a read from before the result was entered.
    const view = render(match('2026-10-04T00:00:00Z'));
    const link = () => view.getByText('Request a correction').closest('a')!;
    expect(link().getAttribute('aria-disabled')).toBe('true');
    view.rerender(match('2026-10-05T00:00:03Z'));
    expect(link().getAttribute('aria-disabled')).toBeNull();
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
