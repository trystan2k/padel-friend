/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode, type ComponentProps, type ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n, supportedLocales, type Locale } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import type {
  NotificationDto,
  NotificationPage
} from '../src/features/notifications/notification-model';
import type { MatchNotificationContext } from '../src/features/notifications/notification-target';
import { RefreshStatusProvider } from '../src/components/RefreshStatusProvider';
import { NotificationsPage } from '../src/features/notifications/NotificationsPage';
import type {
  AttentionItem,
  NotificationAttention
} from '../src/features/notifications/use-notification-attention';

type Command = (options: unknown) => Promise<unknown>;
const mocks = vi.hoisted(() => ({
  list: vi.fn<Command>(),
  attention: vi.fn<Command>(),
  markAll: vi.fn<Command>(),
  markOne: vi.fn<Command>(),
  decide: vi.fn<Command>()
}));

vi.mock('../src/features/notifications/notifications.functions', () => ({
  listMyNotifications: mocks.list,
  listMyNotificationAttention: mocks.attention,
  markAllNotificationsRead: mocks.markAll,
  markNotificationRead: mocks.markOne
}));
vi.mock('../src/features/matches/match-registration.functions', () => ({
  decideMatchRegistration: mocks.decide
}));
vi.mock('@tanstack/react-router', async () => {
  const { createElement, forwardRef } = await import('react');
  return {
    Link: forwardRef(function Link(
      {
        to,
        params,
        ...props
      }: { to: string; params?: Record<string, string>; children?: ReactNode },
      ref
    ) {
      const href = Object.entries(params ?? {}).reduce(
        (path, [key, value]) => path.replace(`$${key}`, value),
        to
      );
      return createElement('a', { ...props, ref, href });
    })
  };
});

const id = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const asOf = '2026-10-15T12:00:00.000Z';

const matchContext: MatchNotificationContext = {
  match_event_id: id(900),
  creator_display_name: 'Organizer',
  scheduled_at: '2026-10-19T09:00:00.000Z',
  timezone: 'UTC',
  venue: 'Padel Arena',
  event_type: 'friendly',
  playing_count: 2,
  reserve_count: 0,
  price_minor: null,
  currency: null
};

const reviewContext: NonNullable<NotificationDto['resultContext']> = {
  notification_id: id(1),
  notification_kind: 'result_review_needed',
  match_event_id: id(900),
  community_id: id(901),
  proposal_id: id(902),
  proposal_version: 1,
  group_number: 1,
  proposal_status: 'pending',
  current_version: 1,
  current_status: 'pending',
  is_current: true,
  classification: 'team_a',
  winner_sets: 2,
  loser_sets: 0,
  score: '6–4, 6–2',
  submitted_by_name: 'Pedro',
  review_deadline_at: '2026-10-18T10:30:00.000Z',
  venue: 'Padel Arena',
  starts_at: '2026-10-14T09:00:00.000Z',
  timezone: 'UTC',
  entry_ready: false
};

function notice(n: number, extra: Partial<NotificationDto> = {}): NotificationDto {
  return {
    id: id(n),
    kind: 'community_role_changed',
    category: 'community',
    created_at: '2026-10-15T11:00:00.000Z',
    read_at: null,
    ...extra
  };
}

function request(n: number, name: string | null = 'Mariana Costa'): AttentionItem {
  return {
    ...notice(n, {
      kind: 'match_registration_requested',
      category: 'matches',
      matchContext: {
        ...matchContext,
        requester_display_name: name,
        registration_attempt_id: id(n + 500),
        registration_status: 'pending',
        can_decide: true
      }
    }),
    deadlineAt: '2026-10-18T22:30:00.000Z'
  };
}

const feed = (items: NotificationDto[], extra: Partial<NotificationPage> = {}) => ({
  items,
  nextCursor: null,
  unreadCount: items.filter((item) => !item.read_at).length,
  asOf,
  ...extra
});
const waiting = (items: AttentionItem[], total = items.length): NotificationAttention => ({
  items,
  total
});
const accepted = (participation: 'playing' | 'reserve') => ({
  status: 'approved',
  replayed: false,
  registration: { participation }
});

function serve(page: NotificationPage, attention: NotificationAttention) {
  mocks.list.mockResolvedValue(page);
  mocks.attention.mockResolvedValue(attention);
}

function renderPage(
  props: ComponentProps<typeof NotificationsPage>,
  locale: Locale = 'en'
): ReturnType<typeof render> {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <NotificationsPage {...props} />
    </I18nextProvider>
  );
}

/** Renders the page with the server answering what the loader returned. */
function open(
  page: NotificationPage,
  attention: NotificationAttention = waiting([]),
  extra: Partial<ComponentProps<typeof NotificationsPage>> = {}
) {
  serve(page, attention);
  return renderPage({ initial: page, attention, timezone: 'UTC', ...extra });
}

const region = (name: string) => screen.getByRole('region', { name });
const button = (name: string) => screen.getByRole('button', { name });
const answerStatus = () => document.querySelector('[data-announcement="answer"]');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.markAll.mockResolvedValue(0);
  mocks.markOne.mockResolvedValue(asOf);
});

afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('notification inbox groups', () => {
  it('lists open requests first and never repeats them below, also after older pages load', async () => {
    const cursor = { sequence: 1, createdAt: asOf, id: id(2) };
    const pending = request(1);
    const page = feed([pending, notice(2)], { nextCursor: cursor, unreadCount: 3 });
    open(page, waiting([pending], 3));
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());

    const needsYou = region('Needs you');
    expect(within(needsYou).getAllByRole('listitem')).toHaveLength(1);
    expect(within(needsYou).getByText('Mariana Costa wants a place')).toBeTruthy();
    expect(within(needsYou).getByText('2 more waiting')).toBeTruthy();
    expect(within(region('Today')).getAllByRole('listitem')).toHaveLength(1);
    expect(within(region('Today')).getByRole('button', { name: 'Mark all read' })).toBeTruthy();
    expect(within(needsYou).queryByRole('button', { name: 'Mark all read' })).toBeNull();

    mocks.list.mockResolvedValueOnce(
      feed([request(1), notice(3, { created_at: '2026-10-10T11:00:00.000Z' })])
    );
    await act(async () => fireEvent.click(button('Load more')));
    expect(within(region('Earlier')).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getAllByText('Mariana Costa wants a place')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('writes one detail line from stored fields and keeps the full time for screen readers', () => {
    open(
      feed([
        notice(1, {
          kind: 'match_registration_approved',
          category: 'matches',
          matchContext: {
            ...matchContext,
            caller_participation: 'playing',
            caller_roster_position: 6
          }
        }),
        notice(2, { kind: 'rating_changed', category: 'rankings' }),
        notice(3, { kind: 'some_future_kind' })
      ])
    );
    expect(screen.getByText(/You’re playing · Group 2 · Padel Arena · /)).toBeTruthy();
    expect(screen.getByText('See your new level')).toBeTruthy();
    expect(screen.getByText('You have a new notification.')).toBeTruthy();
    const time = document.querySelector('time')!;
    expect(time.querySelector('[aria-hidden]')!.textContent).toBe('1 hr');
    expect(time.textContent).toContain('2026');
  });

  it('shows result and other answers as one link to their page', () => {
    const review: AttentionItem = {
      ...notice(1, {
        kind: 'result_review_needed',
        category: 'results',
        resultContext: reviewContext
      }),
      deadlineAt: '2026-10-18T10:30:00.000Z'
    };
    const invite: AttentionItem = {
      ...notice(2, { kind: 'community_invitation' }),
      deadlineAt: null
    };
    open(feed([review, invite]), waiting([review, invite]));

    expect(screen.getByText(/^6–4, 6–2 from Pedro · due Sun/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Review result' }).getAttribute('href')).toContain(
      'result_version=1'
    );
    expect(screen.getByRole('link', { name: 'View invitation' }).getAttribute('href')).toBe(
      `/notifications/${id(2)}`
    );
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('marks a row read when it is opened, also one outside the loaded pages', async () => {
    const old = { ...request(1), matchContext: undefined };
    open(feed([], { unreadCount: 1 }), waiting([old]));
    await act(async () => fireEvent.click(screen.getByRole('link', { name: /New place request/ })));
    expect(mocks.markOne).toHaveBeenCalledWith({ data: { notificationId: id(1) } });
  });

  it('marks everything read and keeps open requests listed', async () => {
    const pending = request(1);
    open(feed([pending, notice(2)]), waiting([pending]));
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    await act(async () => fireEvent.click(button('Mark all read')));
    expect(mocks.markAll).toHaveBeenCalledWith({ data: { before: asOf } });
    expect(region('Needs you')).toBeTruthy();
  });
});

describe('notification inbox states', () => {
  it('shows the next match when there is nothing at all', () => {
    open(feed([]), waiting([]), {
      nextMatch: {
        event_id: id(900),
        venue_name: 'Padel Indoor',
        court_notes: 'Court 3',
        starts_at: '2026-10-15T19:00:00.000Z',
        timezone: 'UTC'
      }
    });
    expect(screen.getByRole('heading', { name: 'You’re all caught up' })).toBeTruthy();
    const next = region('Next up');
    expect(within(next).getByText('Today at 7:00 PM')).toBeTruthy();
    expect(within(next).getByText('Padel Indoor · Court 3')).toBeTruthy();
  });

  it('keeps the category text when another category is empty', async () => {
    open(feed([notice(1)]));
    serve(feed([]), waiting([]));
    fireEvent.click(button('Matches'));
    expect(await screen.findByText('No match notifications.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'You’re all caught up' })).toBeNull();
    expect(button('Matches').getAttribute('aria-current')).toBe('page');
    expect(mocks.attention).toHaveBeenCalledWith({ data: { category: 'matches', limit: 20 } });
  });

  it('shows placeholder rows while another category loads', async () => {
    open(feed([notice(1)]));
    mocks.list.mockReturnValue(new Promise(() => undefined));
    mocks.attention.mockReturnValue(new Promise(() => undefined));
    fireEvent.click(button('Results'));
    expect(screen.getByText('Loading notifications…')).toBeTruthy();
    expect(screen.queryByText('No result notifications.')).toBeNull();
  });

  it('says that items may be missing when the open-action read fails', async () => {
    mocks.list.mockResolvedValue(feed([notice(1)]));
    mocks.attention.mockRejectedValue(new Error('missing function'));
    renderPage({ initial: feed([notice(1)]), attention: null, timezone: null });
    expect(await screen.findByText('Some items may be missing.')).toBeTruthy();
    expect(region('Today')).toBeTruthy();
  });

  it('offers a retry when a category cannot load, and recovers', async () => {
    open(feed([notice(1)]));
    mocks.list.mockRejectedValue(new Error('down'));
    mocks.attention.mockRejectedValue(new Error('down'));
    fireEvent.click(button('Results'));
    expect(await screen.findByText('Could not load notifications.')).toBeTruthy();

    serve(feed([notice(2, { category: 'results' })]), waiting([]));
    await act(async () => fireEvent.click(button('Try again')));
    expect(await screen.findByRole('region', { name: 'Today' })).toBeTruthy();
    expect(screen.queryByText('Could not load notifications.')).toBeNull();
  });

  it('disables every answer while offline', async () => {
    const pending = request(1);
    open(feed([pending, notice(2)]), waiting([pending]));
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText('You are offline. Actions are unavailable.')).toBeTruthy();
    expect(button('Approve').hasAttribute('data-disabled')).toBe(true);
    expect(button('Mark all read').hasAttribute('data-disabled')).toBe(true);
    expect(button('Mark all read').getAttribute('aria-disabled')).toBe('true');
  });

  it.each([
    ['match', { matchContext }, `/matches/${id(900)}`],
    [
      'place request, even an old one',
      { kind: 'match_registration_requested', category: 'matches' as const, matchContext },
      `/matches/${id(900)}/requests`
    ],
    [
      'result',
      {
        category: 'results' as const,
        resultContext: reviewContext
      },
      `/matches/${id(900)}`
    ],
    // Neither context: the row is a router `Link` to the detail page.
    ['notification detail', { matchContext: undefined }, `/notifications/`]
  ])('says Unread on a row that links to a %s', (_name, extra, path) => {
    open(feed([notice(1, extra)]));
    const link = within(region('Today')).getByRole('link', { name: /Unread$/ });
    expect(link.getAttribute('href')).toContain(path);
  });

  it('says when marking read failed and keeps the row unread', async () => {
    mocks.markOne.mockRejectedValue(new Error('down'));
    open(feed([], { unreadCount: 1 }), waiting([{ ...request(1), matchContext: undefined }]));
    await act(async () => fireEvent.click(screen.getByRole('link', { name: /New place request/ })));
    expect(screen.getByRole('alert').textContent).toContain(en.notifications.mutationError);
    expect(screen.getByRole('link', { name: /New place request.*Unread/ })).toBeTruthy();
  });

  it('leaves a failed re-read to the shared notice, with one retry', async () => {
    const page = feed([notice(1)]);
    serve(page, waiting([]));
    await act(async () => {
      render(
        <I18nextProvider i18n={createI18n('en')}>
          <RefreshStatusProvider>
            <NotificationsPage initial={page} attention={waiting([])} timezone="UTC" />
          </RefreshStatusProvider>
        </I18nextProvider>
      );
    });
    mocks.list.mockRejectedValue(new Error('down'));
    mocks.attention.mockRejectedValue(new Error('down'));
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    });
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    expect(screen.queryByText(en.notifications.partial)).toBeNull();
  });

  it('keeps the rows with a stale notice when a refresh fails, and recovers', async () => {
    const page = feed([notice(1)]);
    mocks.list.mockRejectedValue(new Error('down'));
    mocks.attention.mockResolvedValue(waiting([]));
    renderPage({ initial: page, attention: waiting([]), timezone: 'UTC' });
    expect((await screen.findByRole('alert')).textContent).toContain(en.notifications.stale);
    expect(within(region('Today')).getAllByRole('listitem')).toHaveLength(1);

    mocks.list.mockResolvedValue(page);
    await act(async () => fireEvent.click(button('Try again')));
    await waitFor(() => expect(screen.queryByText(en.notifications.stale)).toBeNull());
    expect(within(region('Today')).getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('open-action reads on entry', () => {
  const enter = async (attention: NotificationAttention | null) => {
    const page = feed([notice(1)]);
    serve(page, waiting([]));
    await act(async () => {
      render(
        <StrictMode>
          <I18nextProvider i18n={createI18n('en')}>
            <NotificationsPage initial={page} attention={attention} timezone="UTC" />
          </I18nextProvider>
        </StrictMode>
      );
    });
  };

  it('does not read again what the loader already read, until the category changes', async () => {
    await enter(waiting([]));
    expect(mocks.attention).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(button('Matches')));
    await act(async () => fireEvent.click(button('All')));
    expect(mocks.attention.mock.calls).toEqual([
      [{ data: { category: 'matches', limit: 20 } }],
      [{ data: { category: 'all', limit: 20 } }]
    ]);
  });

  it('reads once when the loader read failed', async () => {
    await enter(null);
    expect(mocks.attention).toHaveBeenCalledExactlyOnceWith({
      data: { category: 'all', limit: 20 }
    });
  });
});

describe('answering a place request', () => {
  const pending = request(1);
  const second = request(2, 'Rafa Gómez');

  it('approves in one tap, announces the outcome and moves focus to the next request', async () => {
    open(feed([pending, second]), waiting([pending, second]));
    mocks.decide.mockImplementation(async () => {
      mocks.attention.mockResolvedValue(waiting([second]));
      return accepted('playing');
    });
    const approve = screen.getAllByRole('button', { name: 'Approve' })[0]!;
    await act(async () => fireEvent.click(approve));

    expect(mocks.decide).toHaveBeenCalledWith({
      data: { event_id: id(900), attempt_id: id(501), decision: 'approve' }
    });
    expect(answerStatus()!.textContent).toBe('Request approved. Mariana Costa is playing.');
    expect(mocks.markOne).toHaveBeenCalledWith({ data: { notificationId: id(1) } });
    await waitFor(() =>
      expect(document.activeElement?.textContent).toContain('Rafa Gómez wants a place')
    );
  });

  it.each([
    [null, "Request approved. Mariana Costa's group is filling."],
    [8, "Request approved. Mariana Costa's group is filling."],
    [3, 'Request approved. Mariana Costa is on the reserve list.'],
    [undefined, 'Request approved. Mariana Costa is on the reserve list.']
  ])('names the place of a waiting player with a maximum of %s', async (maximum, message) => {
    const item = request(1);
    if (maximum !== undefined) item.matchContext!.maximum_registrations = maximum;
    open(feed([item]), waiting([item]));
    mocks.decide.mockResolvedValue(accepted('reserve'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Approve' })));

    expect(answerStatus()!.textContent).toBe(message);
  });

  it('moves focus to the next group heading when the last request is answered', async () => {
    open(feed([pending, notice(3)]), waiting([pending]));
    mocks.decide.mockImplementation(async () => {
      mocks.attention.mockResolvedValue(waiting([]));
      return accepted('reserve');
    });
    await act(async () => fireEvent.click(button('Approve')));
    expect(answerStatus()!.textContent).toContain('on the reserve list');
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Today'));
    expect(screen.queryByRole('region', { name: 'Needs you' })).toBeNull();
  });

  it('declines only after the sheet is confirmed, and returns focus on keep', async () => {
    open(feed([pending, second]), waiting([pending, second]));
    const trigger = screen.getAllByRole('button', { name: 'Decline' })[0]!;
    trigger.focus();
    fireEvent.click(trigger);
    const sheet = await screen.findByRole('dialog', { name: 'Decline Mariana?' });
    expect(
      within(sheet).getByText(/Mariana can ask again until registration closes: Sun/)
    ).toBeTruthy();
    expect(mocks.decide).not.toHaveBeenCalled();

    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep request' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    mocks.decide.mockImplementation(async () => {
      mocks.attention.mockResolvedValue(waiting([second]));
      return { status: 'rejected', replayed: false, registration: {} };
    });
    fireEvent.click(trigger);
    const again = await screen.findByRole('dialog');
    await act(async () =>
      fireEvent.click(within(again).getByRole('button', { name: 'Decline request' }))
    );
    expect(mocks.decide).toHaveBeenCalledWith({
      data: { event_id: id(900), attempt_id: id(501), decision: 'reject' }
    });
    expect(answerStatus()!.textContent).toBe('Request declined.');
    await waitFor(() =>
      expect(document.activeElement?.textContent).toContain('Rafa Gómez wants a place')
    );
  });

  it('keeps the request and says why inside the sheet when declining fails', async () => {
    open(feed([request(1, null)]), waiting([request(1, null)]));
    mocks.decide.mockRejectedValue(new Error('offline'));
    fireEvent.click(button('Decline'));
    const sheet = await screen.findByRole('dialog', { name: 'Decline this request?' });
    await act(async () =>
      fireEvent.click(within(sheet).getByRole('button', { name: 'Decline request' }))
    );
    expect(within(sheet).getByRole('alert').textContent).toContain('Could not save. Try again.');
    expect(mocks.markOne).not.toHaveBeenCalled();
  });

  it.each([
    ['already_resolved', 'This request was already answered.'],
    ['closed', 'Registration has closed.']
  ])('never announces an approval for %s, and reads the list again', async (code, message) => {
    open(feed([pending, notice(3)]), waiting([pending]));
    mocks.decide.mockImplementation(async () => {
      mocks.attention.mockResolvedValue(waiting([]));
      return { status: 'error', code };
    });
    await act(async () => fireEvent.click(button('Approve')));
    expect(screen.getByRole('alert').textContent).toContain(message);
    expect(answerStatus()!.textContent).toBe('');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull());
  });

  it('says an outdated answer once while the list is still being read again', async () => {
    open(feed([pending]), waiting([pending]));
    mocks.decide.mockImplementation(async () => {
      mocks.attention.mockReturnValue(new Promise(() => undefined));
      return { status: 'error', code: 'already_resolved' };
    });
    await act(async () => fireEvent.click(button('Approve')));
    expect(screen.getByRole('alert').textContent).toContain('This request was already answered.');
    expect(button('Approve').hasAttribute('data-disabled')).toBe(true);
  });

  it.each([
    ['full', 'The match is full.', false],
    ['requester_ineligible', 'This player can no longer join.', false],
    ['unavailable', 'Could not save. Try again.', true]
  ])('keeps the row for %s', async (code, message, canApprove) => {
    open(feed([pending]), waiting([pending]));
    mocks.decide.mockResolvedValue({ status: 'error', code });
    await act(async () => fireEvent.click(button('Approve')));
    expect(within(region('Needs you')).getByRole('alert').textContent).toContain(message);
    expect(button('Approve').hasAttribute('data-disabled')).toBe(!canApprove);
    expect(button('Decline').hasAttribute('data-disabled')).toBe(false);
  });

  it('disables both answers while saving', async () => {
    open(feed([pending]), waiting([pending]));
    mocks.decide.mockReturnValue(new Promise(() => undefined));
    fireEvent.click(button('Approve'));
    for (const name of ['Approve', 'Decline'])
      expect(button(name).getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button('Approve'));
    expect(mocks.decide).toHaveBeenCalledTimes(1);
  });
});

describe('notification inbox hydration', () => {
  it.each(
    supportedLocales.flatMap((locale) =>
      ['Europe/Madrid', 'America/Sao_Paulo'].map((zone) => [locale, zone] as const)
    )
  )('renders the same text on server and browser in %s, %s', async (locale, timezone) => {
    const page = feed([notice(1), notice(2, { created_at: '2026-10-14T23:30:00.000Z' })]);
    serve(page, waiting([request(3)]));
    const element = (
      <I18nextProvider i18n={createI18n(locale)}>
        <NotificationsPage initial={page} attention={waiting([request(3)])} timezone={timezone} />
      </I18nextProvider>
    );
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(element);
    const errors: unknown[] = [];
    const root = await act(async () =>
      hydrateRoot(container, element, { onRecoverableError: (error) => errors.push(error) })
    );
    expect(errors).toEqual([]);
    act(() => root.unmount());
    container.remove();
  });
});
