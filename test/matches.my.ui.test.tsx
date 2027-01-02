/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n, type Locale } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';

const mocks = vi.hoisted(() => ({
  list: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  respond: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: mocks.invalidate }),
  useNavigate: () => () => {},
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { search: {} }, isLoading: false }),
  Link: ({
    children,
    to,
    search: _search,
    params: _params,
    activeOptions: _activeOptions,
    ...props
  }: {
    children?: import('react').ReactNode;
    to: string;
    [key: string]: unknown;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  )
}));
vi.mock('../src/features/matches/matches.functions', () => ({ listMatchEvents: mocks.list }));
vi.mock('../src/features/matches/match-invitation.functions', () => ({
  respondMatchEventInvitation: mocks.respond
}));
vi.mock('../src/lib/use-route-refresh', () => ({ useRouteRefresh: () => {} }));
vi.mock('../src/features/notifications/NotificationBadge', () => ({
  NotificationBadge: () => null
}));
import { MatchesPage } from '../src/features/matches/MatchesPage';
import type { MatchEventListItem } from '../src/features/matches/match-contracts';
import type { MatchesData } from '../src/features/matches/load-matches';
import { makeMatchCard, matchCountScenario } from './helpers/match-fixtures';

const copy = en.matches;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const match = (n: number, over: Partial<MatchEventListItem> = {}): MatchEventListItem =>
  makeMatchCard({
    event_id: uuid(n),
    venue_name: `Venue ${n}`,
    starts_at: `2030-06-${10 + n}T18:00:00.000Z`,
    ...matchCountScenario({ accepted: 3 }),
    caller_badge: null,
    caller_participation: null,
    registration_open: true,
    is_past: false,
    ...over
  });
const invited = (
  n: number,
  inviter: string | null = 'Pedro',
  over: Partial<MatchEventListItem> = {}
) =>
  match(n, {
    caller_is_invited: true,
    caller_invitation: {
      id: uuid(100 + n),
      effective_status: 'pending',
      expires_at: '2030-06-01T00:00:00Z',
      inviter_name: inviter
    },
    ...over
  });

type Lists = {
  items?: MatchEventListItem[];
  reply?: MatchEventListItem[];
  next?: MatchEventListItem | null;
  cursor?: string | null;
};
function data({ items = [], reply = [], next = null, cursor = null }: Lists): MatchesData {
  return {
    chrome: {
      communities: [],
      my_communities: [],
      community_id: null,
      unavailable: false,
      unread: 0
    },
    list: {
      requested: {},
      filters: { community_id: null, my_level: false, today: false, event_type: null },
      items,
      cursor,
      asOf: '2030-06-10T08:00:00Z',
      failed: false,
      suggestions: [],
      lead: { reply, next }
    }
  };
}
const page = (value: MatchesData, locale: Locale = 'en') => (
  <I18nextProvider i18n={createI18n(locale)}>
    <MatchesPage entry="my" data={value} />
  </I18nextProvider>
);

/** Renders, and lets `after` be what the next server read returns. */
function mount(before: Lists, after?: Lists) {
  const view = render(page(data(before)));
  mocks.invalidate.mockImplementation(async () => {
    if (after) view.rerender(page(data(after)));
  });
  return view;
}
const list = (items: MatchEventListItem[], rest: Omit<Lists, 'items'> = {}): Lists => ({
  items,
  reply: items.filter((item) => item.caller_invitation?.effective_status === 'pending'),
  ...rest
});
const venues = () =>
  screen.getAllByRole('article').map((card) => card.querySelector('h3 a')?.textContent);
const pills = (card: HTMLElement) =>
  Array.from(card.querySelectorAll('li'), (pill) => pill.textContent);
const button = (action: 'accept' | 'decline', n: number) =>
  screen.getByRole('button', {
    name: copy.reply[`${action}Name`].replace('{{venue}}', `Venue ${n}`)
  });
const section = (name: string) => screen.queryByRole('region', { name });
const accepted = (participation: 'playing' | 'reserve' | null) => ({
  status: 'accepted',
  registration: { lifecycle: 'accepted', participation }
});
const online = (value: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.invalidate.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  online(true);
});

describe('My matches sections', () => {
  const playing = match(2, { caller_participation: 'playing', caller_badge: 'creator' });
  const reconfirm = match(3, { caller_participation: 'reconfirmation_required' });

  it('puts replies first, then the next match, then the other days, each match once', () => {
    const items = [match(1, { status: 'cancelled' }), playing, reconfirm, invited(4)];
    mount({ items, reply: [reconfirm, invited(4)], next: playing });
    expect(venues()).toEqual(['Venue 3', 'Venue 4', 'Venue 2', 'Venue 1']);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      copy.reply.title,
      copy.nextMatch,
      'Tomorrow, Tue, Jun 11'
    ]);
    const [check, invitation, next] = screen.getAllByRole('article');
    // No day heading above a reply, so the date sits with the time.
    expect(check?.textContent).toContain('Thu, Jun 13');
    const link = within(check!).getByRole('link', {
      name: copy.reply.checkName.replace('{{venue}}', 'Venue 3')
    });
    expect(link.textContent).toBe(copy.reply.check);
    expect(within(check!).queryByRole('button')).toBeNull();
    expect(
      within(invitation!)
        .getAllByRole('button')
        .map((b) => b.textContent)
    ).toEqual([copy.reply.decline, copy.reply.accept]);
    expect(pills(invitation!)[0]).toBe('Pedro invited you');
    expect(pills(next!).slice(0, 2)).toEqual([copy.pills.youreIn, copy.pills.organizer]);
    expect(next?.textContent).toContain('in 2 days');
  });

  it('keeps an accepted invitation that waits for approval out of the replies', () => {
    mount({
      items: [
        invited(1, 'Pedro', {
          caller_invitation: {
            id: uuid(101),
            effective_status: 'accepted',
            expires_at: '2030-06-01T00:00:00Z',
            inviter_name: 'Pedro'
          },
          caller_requires_approval: true
        })
      ]
    });
    expect(section(copy.reply.title)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(pills(screen.getByRole('article'))).toContain(copy.pills.approval);
  });

  it('names no inviter when the name is missing', () => {
    mount(list([invited(1, null)]));
    expect(pills(screen.getByRole('article'))[0]).toBe(copy.badges.invited);
  });

  it('shows the waiting note that fits until the player no longer waits', () => {
    mount({
      items: [
        match(1, { caller_participation: 'reserve', caller_reserve_position: 3 }),
        match(2, {
          ...matchCountScenario({ accepted: 7 }),
          maximum_registrations: 7,
          caller_participation: 'reserve',
          caller_reserve_position: 3
        }),
        match(3, { caller_participation: 'reserve_not_playing' })
      ]
    });
    const [filling, queued, out] = screen.getAllByRole('article');
    expect(pills(filling!)[0]).toBe(copy.pills.groupFilling);
    expect(filling?.textContent).toContain(copy.detail.fillingNotice);
    expect(filling?.textContent).not.toContain(copy.detail.reserveNotice);
    expect(pills(queued!)[0]).toBe('Reserve #3');
    expect(queued?.textContent).toContain(copy.detail.reserveNotice);
    expect(out?.textContent).not.toContain(copy.detail.reserveNotice);
    expect(out?.textContent).not.toContain(copy.detail.fillingNotice);
  });

  it('does not repeat a match after Load more', async () => {
    mocks.list.mockResolvedValue({
      items: [playing, invited(5), match(6)],
      next_cursor: null,
      as_of: '2030-06-10T08:00:00Z'
    });
    mount({ items: [match(1)], reply: [invited(5)], next: playing, cursor: 'more' });
    await userEvent.setup().click(screen.getByRole('button', { name: copy.loadMore }));
    expect(venues()).toEqual(['Venue 5', 'Venue 2', 'Venue 1', 'Venue 6']);
  });

  it('offers to find or create a match when there is none', () => {
    mount({});
    const empty = screen.getByRole('heading', { name: copy.empty.my }).parentElement!;
    expect(within(empty).getByRole('link', { name: copy.empty.find }).getAttribute('href')).toBe(
      '/matches'
    );
    expect(within(empty).getByRole('link', { name: copy.create }).getAttribute('href')).toBe(
      '/matches/create'
    );
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(1);
  });
});

describe('answering an invitation from the list', () => {
  const two = [invited(1), invited(2)];
  const statuses = () => screen.getAllByRole('status').map((node) => node.textContent);
  const said = (text: string) =>
    waitFor(() => expect(statuses().some((value) => value?.includes(text))).toBe(true));
  const focused = () => document.activeElement?.textContent;

  it.each([
    ['playing', accepted('playing'), { caller_participation: 'playing' }, copy.pills.youreIn],
    [
      'group filling',
      accepted('reserve'),
      { caller_participation: 'reserve', caller_reserve_position: 2 },
      copy.reply.filling
    ],
    [
      'reserve queue',
      accepted('reserve'),
      {
        ...matchCountScenario({ accepted: 6 }),
        maximum_registrations: 7,
        caller_participation: 'reserve',
        caller_reserve_position: 2
      },
      "You're on the reserve list, place 2"
    ],
    ['reconfirming', accepted(null), {}, copy.reply.accepted],
    [
      'approval',
      { status: 'accepted', registration: { lifecycle: 'pending' } },
      {},
      copy.reply.sent
    ]
  ] as const)('says what happened when accepting: %s', async (_name, result, row, text) => {
    mocks.respond.mockResolvedValue(result);
    mount(list(two), list([match(1, row), invited(2)]));
    await userEvent.setup().click(button('accept', 1));
    await said(text);
    expect(mocks.respond).toHaveBeenCalledExactlyOnceWith({
      data: { event_id: uuid(1), invitation_id: uuid(101), response: 'accept' }
    });
    // Focus moves to the next reply.
    expect(focused()).toBe('Venue 2');
  });

  it('never says the player is in without a confirmed place', async () => {
    mocks.respond.mockResolvedValue(accepted('reserve'));
    mount(list(two), list([invited(2)]));
    await userEvent.setup().click(button('accept', 1));
    // Without the row, nothing tells a filling group from a queue.
    await said(copy.reply.accepted);
    expect(screen.queryByText(copy.pills.youreIn)).toBeNull();
    expect(screen.queryByText(copy.reply.reserve)).toBeNull();
    expect(screen.queryByText(copy.reply.filling)).toBeNull();
  });

  it('removes a declined card even when the list cannot be re-read', async () => {
    mocks.respond.mockResolvedValue({ status: 'declined', registration: null });
    mount(list(two));
    mocks.invalidate.mockRejectedValue(new Error('down'));
    await userEvent.setup().click(button('decline', 1));
    await said(copy.reply.declined);
    expect(venues()).toEqual(['Venue 2']);
    expect(focused()).toBe('Venue 2');
  });

  it('moves focus to the section heading after the last reply', async () => {
    mocks.respond.mockResolvedValue({ status: 'declined', registration: null });
    mount(list(two), list([invited(1)]));
    await userEvent.setup().click(button('decline', 2));
    await said(copy.reply.declined);
    expect(focused()).toBe(copy.reply.title);
  });

  it('moves focus to the page title when no reply is left', async () => {
    mocks.respond.mockResolvedValue({ status: 'declined', registration: null });
    mount(list([invited(1)]), {});
    await userEvent.setup().click(button('decline', 1));
    await said(copy.reply.declined);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('waits for the re-read that arrives after the refresh resolves', async () => {
    mocks.respond.mockResolvedValue({ status: 'declined', registration: null });
    const view = mount(list([invited(1)]));
    mocks.invalidate.mockResolvedValue(undefined);
    await userEvent.setup().click(button('decline', 1));
    await said(copy.reply.declined);
    view.rerender(page(data({})));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it.each([
    ['answered on another device', 'already_resolved', copy.invitations.errors.alreadyResolved],
    ['gone', 'not_found', copy.invitations.errors.notFound],
    ['closed', 'closed', copy.invitations.errors.closed]
  ])('refreshes and explains an invitation that is %s', async (_name, code, text) => {
    mocks.respond.mockResolvedValue({ status: 'error', code });
    mount(list(two), list([invited(2)]));
    await userEvent.setup().click(button('accept', 1));
    await said(text);
    expect(mocks.invalidate).toHaveBeenCalledOnce();
    expect(venues()).toEqual(['Venue 2']);
    expect(focused()).toBe('Venue 2');
  });

  it('takes the re-read after an answer even with a page added', async () => {
    mocks.respond.mockResolvedValue(accepted('playing'));
    mocks.list.mockResolvedValue({ items: [match(3)], next_cursor: null });
    mount(list(two, { cursor: 'next' }), list([invited(2)]));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: copy.loadMore }));
    expect(venues()).toEqual(['Venue 1', 'Venue 2', 'Venue 3']);
    await user.click(button('accept', 1));
    await said(copy.pills.youreIn);
    expect(venues()).toEqual(['Venue 2']);
  });

  /** A re-read that got no response. */
  function lost(): MatchesData {
    const value = data({});
    value.list.failed = true;
    value.list.lost = true;
    return value;
  }

  it('moves focus at once when the re-read gets no response, and not again later', async () => {
    mocks.respond.mockResolvedValue({ status: 'declined', registration: null });
    const view = mount(list(two));
    mocks.invalidate.mockImplementation(async () => view.rerender(page(lost())));
    await userEvent.setup().click(button('decline', 1));
    await said(copy.reply.declined);
    expect(focused()).toBe('Venue 2');
    const tab = screen.getByRole('link', { name: copy.tabs.past });
    tab.focus();
    view.rerender(page(data(list([invited(2)]))));
    expect(document.activeElement).toBe(tab);
  });

  it('keeps added pages on a later read once a lost re-read has ended', async () => {
    mocks.respond.mockResolvedValue(accepted('playing'));
    mocks.list.mockResolvedValue({ items: [match(3)], next_cursor: null });
    const view = mount(list(two, { cursor: 'next' }));
    mocks.invalidate.mockImplementation(async () => view.rerender(page(lost())));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: copy.loadMore }));
    await user.click(button('accept', 1));
    await said(copy.pills.youreIn);
    view.rerender(page(data(list(two, { cursor: 'next' }))));
    expect(venues()).toEqual(['Venue 1', 'Venue 2', 'Venue 3']);
  });

  it('replaces added pages on Retry after the answer re-read got no response', async () => {
    mocks.respond.mockResolvedValue(accepted('playing'));
    mocks.list.mockResolvedValue({ items: [match(3)], next_cursor: null });
    const view = mount(list(two, { cursor: 'next' }));
    mocks.invalidate.mockImplementationOnce(async () => view.rerender(page(lost())));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: copy.loadMore }));
    await user.click(button('accept', 1));
    await said(copy.pills.youreIn);
    mocks.invalidate.mockImplementation(async () => view.rerender(page(data(list([invited(2)])))));
    await user.click(screen.getByRole('button', { name: copy.retry }));
    expect(venues()).toEqual(['Venue 2']);
  });

  it('refreshes an expired invitation', async () => {
    mocks.respond.mockResolvedValue({ status: 'expired', registration: null });
    mount(list(two), list([invited(2)]));
    await userEvent.setup().click(button('accept', 1));
    await said(copy.invitations.errors.expired);
    expect(venues()).toEqual(['Venue 2']);
  });

  it.each([
    ['full', copy.invitations.errors.full],
    ['unavailable', copy.invitations.errors.unavailable]
  ])('keeps both buttons and focus when the answer is %s', async (code, text) => {
    mocks.respond.mockResolvedValue({ status: 'error', code });
    mount(list(two));
    await userEvent.setup().click(button('accept', 1));
    expect((await screen.findByRole('alert')).textContent).toBe(text);
    expect(button('accept', 1)).toBe(document.activeElement);
    expect(button('decline', 1)).toBeTruthy();
    // Only an unknown outcome is read back: the answer may have been stored.
    expect(mocks.invalidate).toHaveBeenCalledTimes(code === 'unavailable' ? 1 : 0);
  });

  it('says one thing about being offline at a time', () => {
    const connect = (value: boolean) => {
      online(value);
      fireEvent(window, new Event(value ? 'online' : 'offline'));
    };
    const view = mount(list(two));
    // The list is current: only the offline line.
    connect(false);
    expect(screen.getByText(copy.offline)).toBeTruthy();
    expect(screen.queryByText(copy.stale)).toBeNull();
    // A lost read: only the stale notice.
    const unanswered = data({});
    unanswered.list.failed = true;
    unanswered.list.lost = true;
    view.rerender(page(unanswered));
    expect(screen.getByText(copy.stale)).toBeTruthy();
    expect(screen.queryByText(copy.offline)).toBeNull();
    connect(true);
    view.rerender(page(data(list(two))));
    expect(screen.queryByText(copy.stale)).toBeNull();
    expect(screen.queryByText(copy.offline)).toBeNull();
  });

  it('sends nothing offline and says it could not save', async () => {
    mount(list(two));
    online(false);
    await userEvent.setup().click(button('accept', 1));
    expect(screen.getByRole('alert').textContent).toBe(copy.invitations.errors.unavailable);
    expect(mocks.respond).not.toHaveBeenCalled();
  });

  it('disables the buttons while saving, keeps focus and claims nothing', async () => {
    let finish: (value: unknown) => void = () => {};
    mocks.respond.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    mount(list(two), list([invited(2)]));
    await userEvent.setup().click(button('accept', 1));
    for (const [action, n] of [
      ['accept', 1],
      ['decline', 1],
      ['accept', 2]
    ] as const)
      expect(button(action, n).getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button('accept', 1));
    expect(statuses().join('')).toBe('');
    fireEvent.click(button('decline', 1));
    expect(mocks.respond).toHaveBeenCalledOnce();
    await act(async () => finish(accepted('playing')));
    await said(copy.pills.youreIn);
  });
});
