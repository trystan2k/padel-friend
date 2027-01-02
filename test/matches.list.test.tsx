/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { Locale } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import * as stylex from '@stylexjs/stylex';
import { styles as buttonStyles } from '../src/components/ui/Button/button.styles';

type Location = { search: object; loading: boolean };
const mocks = vi.hoisted(() => ({
  list: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>(),
  navigate: vi.fn<(options: unknown) => Promise<void>>(),
  location: { search: {}, loading: false } as Location,
  refresh: vi.fn<(options: { enabled?: boolean }) => void>(),
  communities: vi.fn<() => Promise<unknown>>(),
  // One router per test: the switch in flight is kept by router.
  router: {} as Record<string, unknown>
}));
vi.mock('../src/features/community/community.functions', () => ({
  listMyCommunities: mocks.communities
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => mocks.router,
  useNavigate: () => mocks.navigate,
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { search: mocks.location.search }, isLoading: mocks.location.loading }),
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
vi.mock('../src/features/matches/matches-chrome.functions', () => ({
  getMatchesChrome: vi.fn<() => Promise<unknown>>()
}));
vi.mock('../src/lib/use-route-refresh', () => ({ useRouteRefresh: mocks.refresh }));
vi.mock('../src/features/notifications/NotificationBadge', () => ({
  NotificationBadge: () => null
}));
import { Button } from '../src/components/ui/Button/Button';
import { MatchCard } from '../src/features/matches/MatchCard';
import { MatchesPage } from '../src/features/matches/MatchesPage';
import type { MatchEventListItem } from '../src/features/matches/match-model';
import type { MatchesData } from '../src/features/matches/load-matches';
import { searchOf, type MatchListFilters } from '../src/features/matches/matches-search';
import { makeMatchCard, matchCountScenario } from './helpers/match-fixtures';

const event = (
  id: number,
  count: number,
  badge: MatchEventListItem['caller_badge'] = null
): MatchEventListItem =>
  makeMatchCard({
    event_id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    community_id: '11111111-1111-4111-8111-111111111111',
    community_name: 'Club Norte',
    creator_id: '22222222-2222-4222-8222-222222222222',
    creator_name: 'Ana Silva',
    creator_level: 3.5,
    starts_at: '2026-10-20T18:30:00.000Z',
    timezone: 'Europe/Madrid',
    event_type: 'competitive',
    visibility: 'community_open',
    team_assignment_mode: 'PREDEFINED_TEAMS',
    venue_name: 'Court Central',
    maps_url: 'https://www.google.com/maps/place/Court+Central',
    photo_url: 'https://example.test/photo.jpg',
    price_minor: 1250,
    currency: 'EUR',
    registration_cutoff_at: '2026-10-20T17:30:00Z',
    ...matchCountScenario({ accepted: count }),
    caller_badge: badge,
    is_past: false,
    registration_open: true,
    caller_eligibility: 'member',
    caller_requires_approval: false
  });
const copy = en.matches;
const pillTexts = (card: HTMLElement) =>
  Array.from(card.querySelectorAll('li'), (pill) => pill.textContent);
type PageProps = {
  entry?: 'available' | 'my' | 'past';
  items?: MatchEventListItem[];
  cursor?: string | null;
  asOf?: string | null;
  failed?: boolean;
  filters?: Partial<MatchListFilters>;
  suggestions?: MatchEventListItem[];
  chrome?: Partial<NonNullable<MatchesData['chrome']>>;
};
const clubId = '11111111-1111-4111-8111-111111111111';
function pageData({
  items = [],
  cursor = null,
  asOf = null,
  failed = false,
  filters = {},
  suggestions = [],
  chrome = {}
}: PageProps): MatchesData {
  const applied: MatchListFilters = {
    community_id: null,
    my_level: false,
    today: false,
    event_type: null,
    ...filters
  };
  return {
    chrome: {
      communities: [{ id: clubId, name: 'Club Norte' }],
      my_communities: [],
      community_id: applied.community_id,
      unavailable: false,
      unread: 0,
      level: 3.82,
      ...chrome
    },
    list: {
      requested: searchOf(applied),
      filters: applied,
      items,
      cursor,
      asOf,
      failed,
      suggestions
    }
  };
}
const page = (
  data: MatchesData,
  entry: PageProps['entry'] = 'available',
  locale: Locale = 'en'
) => (
  <I18nextProvider i18n={createI18n(locale)}>
    <MatchesPage entry={entry} data={data} />
  </I18nextProvider>
);
function mount(props: PageProps = {}, locale: Locale = 'en') {
  return render(page(pageData(props), props.entry, locale));
}
/** The router the switcher uses; `preloadRoute` is what the destination's loader answered. */
function makeRouter() {
  const state = { location: { pathname: '/matches', searchStr: '' } };
  return {
    state,
    invalidate: mocks.invalidate,
    clearCache: vi.fn<() => void>(),
    preloadRoute: vi.fn<(destination: unknown) => Promise<unknown>>(),
    buildLocation: () => state.location,
    matchRoutes: () => [],
    navigate: vi.fn<(destination: unknown) => Promise<void>>(async () => {})
  };
}
let router = makeRouter();
beforeEach(() => {
  router = makeRouter();
  mocks.router = router;
  mocks.communities.mockRejectedValue(new Error('OPERATION_FAILED'));
});
const switcher = () => screen.getByRole('button', { name: /, switch community$/ });
const noSwitcher = () => screen.queryByRole('button', { name: /switch community/i });
const online = (value: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value });
afterEach(() => {
  cleanup();
  mocks.list.mockReset();
  mocks.invalidate.mockReset();
  mocks.navigate.mockReset();
  mocks.location.search = {};
  mocks.location.loading = false;
  online(true);
});

describe('match list surfaces', () => {
  it('offers Retry as a small button inside the error notice', () => {
    mount({ failed: true });
    const retry = screen.getByRole('button', { name: copy.retry });
    for (const className of stylex.props(buttonStyles.sm).className!.split(' '))
      expect(retry.classList.contains(className)).toBe(true);
  });

  it('keeps a cancelled My Matches card without recruitment or invitation copy', () => {
    mount({
      entry: 'my',
      items: [
        {
          ...event(1, 0, 'invited'),
          status: 'cancelled',
          registration_open: false,
          caller_is_invited: true
        }
      ]
    });
    const card = screen.getByRole('article');
    expect(pillTexts(card)).toEqual([copy.management.cancelled, copy.type.competitive]);
    expect(card.querySelector('[data-seat]')).toBeNull();
    expect(card.textContent).not.toContain(copy.badges.invited);
  });
  it('renders the venue link, time, level, informational price and seats', () => {
    mount({
      items: [{ ...event(1, 1), restriction_enabled: true, min_level: 2.5, max_level: 5 }]
    });
    const card = screen.getByRole('article', { name: 'Court Central' });
    expect(card.textContent).toContain('8:30 PM');
    expect(card.textContent).toContain('Level 2.5–5.0 · ');
    expect(card.textContent).toContain(`${copy.card.pricePerPlayer}: €12.50`);
    expect(card.textContent).toContain('3 places left');
    expect(card.querySelectorAll('[data-seat="taken"]')).toHaveLength(1);
    expect(card.querySelectorAll('[data-seat="free"]')).toHaveLength(3);
    expect(card.textContent).not.toContain('Europe/Madrid');
    // The venue is the only thing to activate: no map link, nothing nested.
    expect(within(card).getAllByRole('link')).toHaveLength(1);
    expect(within(card).getByRole('link', { name: 'Court Central' })).toBeTruthy();
    expect(card.querySelector('a a, a button, button a, button button')).toBeNull();
    // Organizer, team mode, maximum and map moved to Match detail.
    expect(card.textContent).not.toMatch(/Ana Silva|Predefined teams|Unlimited/);
    expect(screen.getByRole('heading', { level: 2, name: 'Tue, Oct 20' })).toBeTruthy();
  });
  it('names the timezone only when the list has more than one', () => {
    mount({ items: [event(1, 1), { ...event(2, 1), timezone: 'Europe/Lisbon' }] });
    const [madrid, lisbon] = screen.getAllByRole('article');
    expect(madrid?.textContent).toContain('Europe/Madrid');
    expect(lisbon?.textContent).toContain('Europe/Lisbon');
  });
  it.each([
    ['en', 0, '4 places left'],
    ['en', 3, '1 place left'],
    ['pt-BR', 2, '2 vagas'],
    ['pt-BR', 3, '1 vaga'],
    ['es', 2, 'Quedan 2 plazas'],
    ['es', 3, 'Queda 1 plaza']
  ] as const)('formats seat plurals in %s', (locale, count, expected) => {
    mount({ items: [event(2, count)] }, locale);
    expect(screen.getByRole('article').textContent).toContain(expected);
  });
  it.each([
    ['creator', ['Organizer', 'Competitive']],
    ['playing', ["You're in", 'Competitive']],
    ['reserve', ['Group filling', 'Competitive']],
    ['reserve_not_playing', ['Not playing', 'Competitive']],
    ['reconfirmation_required', ['Reconfirm', 'Competitive']],
    ['invited', ["You're invited", 'Competitive']]
  ] as const)('keeps a visible sign for badge %s', (badge, pills) => {
    mount({
      entry: 'my',
      items: [{ ...event(3, 4, badge), caller_is_invited: badge === 'invited' }]
    });
    expect(pillTexts(screen.getByRole('article'))).toEqual(pills);
  });
  it('uses the caller details when the list sends them', () => {
    mount({
      entry: 'my',
      items: [
        {
          ...event(4, 9, 'creator'),
          maximum_registrations: 10,
          caller_participation: 'reserve',
          caller_reserve_position: 3
        },
        {
          ...event(5, 3),
          caller_invitation: {
            id: 'invitation',
            effective_status: 'pending',
            expires_at: '2026-10-20T17:30:00Z',
            inviter_name: 'Pedro'
          }
        }
      ]
    });
    // The invitation waits for a reply, so it comes first.
    const [invited, reserve] = screen.getAllByRole('article');
    expect(pillTexts(reserve!)).toEqual(['Reserve #3', 'Organizer', 'Competitive']);
    expect(pillTexts(invited!)).toEqual(['Pedro invited you', 'Competitive']);
  });
  it.each([
    [null, 'Group filling', copy.detail.fillingNotice, '3 more to play'],
    [7, 'Reserve #1', copy.detail.reserveNotice, 'Reserve open']
  ])(
    'tells a waiting player what they wait for with a maximum of %s',
    (maximum, pill, note, seats) => {
      mount({
        entry: 'my',
        items: [
          {
            ...event(6, 5),
            maximum_registrations: maximum,
            caller_participation: 'reserve',
            caller_reserve_position: 1
          }
        ]
      });
      const card = screen.getByRole('article');
      expect(pillTexts(card)).toContain(pill);
      expect(card.textContent).toContain(note);
      expect(card.textContent).toContain(seats);
    }
  );
  it('sets current tab, has no unsupported controls, and only shows load more for a cursor', () => {
    mount({ items: [event(4, 4)], cursor: 'next' });
    expect(
      screen.getByRole('link', { name: copy.tabs.available }).getAttribute('aria-current')
    ).toBe('page');
    expect(
      screen.getByRole('link', { name: copy.tabs.my }).getAttribute('aria-current')
    ).toBeNull();
    expect(screen.getByRole('button', { name: copy.loadMore })).toBeTruthy();
    expect(screen.queryByText(/Ranked|League|pay|book/i)).toBeNull();
    cleanup();
    mount();
    expect(screen.queryByRole('button', { name: copy.loadMore })).toBeNull();
  });
  it.each([
    ['available', '/matches', copy.tabs.available],
    ['my', '/matches/my', copy.tabs.my],
    ['past', '/matches/past', copy.tabs.past]
  ] as const)('uses exact active matching for %s tab', (entry, path, label) => {
    mount({ entry });
    const links = screen.getAllByRole('link');
    expect(
      links.find((link) => link.getAttribute('href') === path)?.getAttribute('aria-current')
    ).toBe('page');
    expect(links.filter((link) => link.getAttribute('aria-current') === 'page')).toHaveLength(1);
    expect(links.find((link) => link.textContent === label)?.getAttribute('aria-current')).toBe(
      'page'
    );
  });
  const approval = (id: number, over: Partial<MatchEventListItem> = {}) => ({
    ...event(id, 3),
    caller_eligibility: 'out_of_range' as const,
    caller_requires_approval: true,
    ...over
  });
  const ranked = { competition_status: 'ranked' as const, league_name: 'Spring League' };
  const closed = { registration_open: false, registration_cutoff_at: '2026-10-19T00:00:00Z' };

  it.each([
    ['available', {}, ['Competitive', 'Approval']],
    ['available', ranked, ['Competitive', 'Ranked, Spring League', 'Approval']],
    [
      'available',
      { ...ranked, caller_badge: 'creator' as const, caller_requires_approval: false },
      ['Competitive', 'Ranked, Spring League', 'Organizer']
    ],
    [
      'available',
      { ...ranked, ...closed, caller_badge: 'playing' as const },
      ['Registration closed', "You're in", 'Competitive']
    ],
    ['my', { ...ranked, caller_badge: 'playing' as const }, ["You're in", 'Ranked, Spring League']]
  ] as const)('limits and orders the %s pills %#', (entry, over, pills) => {
    mount({
      entry,
      asOf: '2026-10-19T12:00:00Z',
      items: [approval(10, over)]
    });
    expect(pillTexts(screen.getByRole('article'))).toEqual(pills);
  });
  it('lets Organizer give way to the type on Available', () => {
    mount({
      asOf: '2026-10-19T12:00:00Z',
      items: [{ ...event(11, 4), ...ranked, ...closed, caller_badge: 'creator' as const }]
    });
    expect(pillTexts(screen.getByRole('article'))).toEqual([
      'Registration closed',
      'Competitive',
      'Ranked, Spring League'
    ]);
  });
  it('does not call a full match closed before its cutoff', () => {
    mount({
      asOf: '2026-10-19T12:00:00Z',
      items: [{ ...event(12, 4), maximum_registrations: 4, registration_open: false }]
    });
    const card = screen.getByRole('article');
    expect(card.textContent).toContain('Full');
    expect(card.textContent).not.toContain(copy.detail.registrationClosed);
  });
  it('keeps the approval sentence as the note when its pill does not fit', () => {
    mount({
      asOf: '2026-10-19T12:00:00Z',
      items: [
        approval(13, { ...ranked, ...closed }),
        approval(14, { caller_eligibility: 'nonmember' }),
        approval(15, { caller_eligibility: 'ranked_members_only', caller_requires_approval: false })
      ]
    });
    const [full, fits, members] = screen.getAllByRole('article');
    expect(full?.textContent).toContain(copy.detail.outOfRangeApprovalRequired);
    expect(pillTexts(fits!)).toContain('Approval');
    expect(fits?.textContent).not.toContain(copy.detail.guestApprovalRequired);
    expect(members?.textContent).toContain(copy.detail.rankedMembersOnly);
  });
  it('shows distinct empty, error and offline states', async () => {
    mount();
    expect(screen.getByText(copy.empty.available)).toBeTruthy();
    cleanup();
    mount({ failed: true });
    expect(screen.getByRole('alert').textContent).toContain(copy.error);
    cleanup();
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
    mocks.list.mockRejectedValue(new Error('offline'));
    mount({ items: [event(5, 0)], cursor: 'cursor' });
    await userEvent.setup().click(screen.getByRole('button', { name: copy.loadMore }));
    expect(await screen.findByText(copy.offline)).toBeTruthy();
  });
  it('replaces failed loader state when a retry returns events', () => {
    const view = mount({ failed: true });
    view.rerender(page(pageData({ items: [event(25, 1)] })));
    expect(screen.getByRole('article').textContent).toContain('Court Central');
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('keeps the list when a re-read of the same choice fails, and says so', () => {
    const view = mount({ items: [event(25, 1)] });
    view.rerender(page(pageData({ failed: true })));
    expect(screen.getByRole('article')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain(copy.error);
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(mocks.invalidate).toHaveBeenCalledOnce();
  });
  it('recovers pagination when the browser reports reconnection', async () => {
    mocks.list.mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    mount({ items: [event(26, 0)], cursor: 'cursor' });
    // No event yet: the failed page is what reports it.
    online(false);
    await user.click(screen.getByRole('button', { name: copy.loadMore }));
    expect(await screen.findByText(copy.offline)).toBeTruthy();
    mocks.list.mockResolvedValueOnce({ items: [event(27, 1)], next_cursor: null });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true });
    window.dispatchEvent(new Event('online'));
    await user.click(await screen.findByRole('button', { name: copy.loadMore }));
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });
  it('sends the identical page snapshot on loadMore and retry across the start and cutoff', async () => {
    // The fixture event starts 2026-10-20T18:30Z with a 17:30Z cutoff; the
    // frozen clock starts before both and jumps past both mid-test. The pages
    // must keep the database-issued snapshot, never a freshly computed one.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T10:00:00.000Z'));
    const snapshot = '2026-01-01T00:00:00.000Z';
    try {
      mocks.list.mockRejectedValueOnce(new Error('load failed'));
      mount({ items: [event(1, 4)], cursor: 'page-2', asOf: snapshot });
      fireEvent.click(screen.getByRole('button', { name: copy.loadMore }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(mocks.list).toHaveBeenCalledExactlyOnceWith({
        data: { entry: 'available', cursor: 'page-2', limit: 20, as_of: snapshot }
      });
      expect(screen.getByRole('alert').textContent).toContain(copy.error);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2 * 86_400_000);
      });
      mocks.list.mockResolvedValueOnce({
        items: [event(41, 0)],
        next_cursor: null,
        as_of: snapshot
      });
      fireEvent.click(screen.getByRole('button', { name: copy.retry }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(mocks.list).toHaveBeenLastCalledWith({
        data: { entry: 'available', cursor: 'page-2', limit: 20, as_of: snapshot }
      });
      expect(screen.getAllByRole('article')).toHaveLength(2);
      expect(screen.queryByRole('button', { name: copy.retry })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it('installs a new snapshot on refresh and drops a stale in-flight page entirely', async () => {
    let resolveStale: (result: unknown) => void = () => {};
    mocks.list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStale = resolve;
        })
    );
    const staleSnapshot = '2026-01-01T00:00:00.000Z';
    const freshSnapshot = '2026-02-02T00:00:00.000Z';
    const view = mount({
      items: [event(1, 4)],
      cursor: 'stale-page',
      asOf: staleSnapshot
    });
    fireEvent.click(screen.getByRole('button', { name: copy.loadMore }));
    expect(mocks.list).toHaveBeenCalledExactlyOnceWith({
      data: { entry: 'available', cursor: 'stale-page', limit: 20, as_of: staleSnapshot }
    });

    // Loader data of a new choice: items, cursor AND snapshot install together. A background
    // re-read of the same choice is ignored while a page loads.
    view.rerender(
      page(
        pageData({
          items: [{ ...event(50, 8), maximum_registrations: 10 }],
          cursor: 'fresh-page',
          asOf: freshSnapshot,
          filters: { today: true }
        })
      )
    );
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('article').textContent).toContain('Reserve open');

    // The in-flight response belongs to the discarded generation: it may not
    // append its card nor overwrite the fresh cursor or snapshot.
    await act(async () => {
      resolveStale({ items: [event(60, 0)], next_cursor: 'stale-cursor', as_of: staleSnapshot });
    });
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('article').textContent).toContain('Reserve open');
    expect(screen.queryByText('4 places left')).toBeNull();

    // A loadMore under the refreshed generation proves the snapshot and cursor
    // really are the new ones and that appends still work.
    mocks.list.mockResolvedValueOnce({
      items: [event(61, 0)],
      next_cursor: null,
      as_of: freshSnapshot
    });
    fireEvent.click(screen.getByRole('button', { name: copy.loadMore }));
    await act(async () => {});
    expect(mocks.list).toHaveBeenNthCalledWith(2, {
      data: {
        entry: 'available',
        cursor: 'fresh-page',
        limit: 20,
        as_of: freshSnapshot,
        today: true
      }
    });
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: copy.loadMore })).toBeNull();
  });
});

describe('background re-reads and pages', () => {
  const refreshEnabled = () => mocks.refresh.mock.lastCall![0].enabled;
  const loadMore = () => fireEvent.click(screen.getByRole('button', { name: copy.loadMore }));
  const reread = () => pageData({ items: [event(1, 2)], cursor: 'page-2' });
  function pendingPage() {
    let resolve: (result: unknown) => void = () => {};
    mocks.list.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    return () => act(async () => resolve({ items: [event(2, 1)], next_cursor: null }));
  }

  it('pauses while a page loads and keeps the page when a re-read lands first', async () => {
    const arrive = pendingPage();
    const view = mount({ items: [event(1, 1)], cursor: 'page-2' });
    expect(refreshEnabled()).toBe(true);
    loadMore();
    expect(refreshEnabled()).toBe(false);
    view.rerender(page(reread()));
    await arrive();
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });
  it('keeps the added page when a re-read of the same choice lands after it', async () => {
    const arrive = pendingPage();
    const view = mount({ items: [event(1, 1)], cursor: 'page-2' });
    loadMore();
    await arrive();
    view.rerender(page(reread()));
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: copy.loadMore })).toBeNull();
  });
  it('still replaces the pages for another choice', async () => {
    const arrive = pendingPage();
    const view = mount({ items: [event(1, 1)], cursor: 'page-2' });
    loadMore();
    await arrive();
    view.rerender(page(pageData({ items: [event(3, 1)], filters: { today: true } })));
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });
  it('re-reads, and does not load the next page, on Retry after a failed re-read', () => {
    const view = mount({ items: [event(1, 1)], cursor: 'page-2' });
    view.rerender(page(pageData({ failed: true })));
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(mocks.invalidate).toHaveBeenCalledOnce();
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it('keeps the list, chips and community when the new read gets no response', () => {
    const view = mount({ items: [event(1, 1)] });
    const lost = pageData({ failed: true, filters: { today: true, community_id: clubId } });
    lost.list.lost = true;
    lost.chrome = null;
    view.rerender(page(lost));
    expect(screen.getByRole('article')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Today' }).getAttribute('aria-checked')).toBe(
      'false'
    );
    expect(switcher().textContent).toContain(copy.allCommunities);
    expect(screen.getByRole('alert').textContent).toContain(copy.stale);
    expect(screen.queryByText(copy.communitiesError)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(mocks.invalidate).toHaveBeenCalledOnce();
    view.rerender(page(pageData({ items: [event(2, 1), event(3, 1)], filters: { today: true } })));
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it.each(['my', 'past'] as const)('signals a community switch on the %s tab', (entry) => {
    const before = pageData({ items: [event(1, 1)] });
    const tree = () => page(before, entry);
    const view = render(tree());
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    mocks.location.search = { community: clubId };
    mocks.location.loading = true;
    view.rerender(tree());
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.getByText(copy.loading)).toBeTruthy();
  });
  it('capitalizes the date in a card time line in Spanish', () => {
    render(
      <I18nextProvider i18n={createI18n('es')}>
        <MatchCard event={event(1, 1)} asOf="2026-10-18T06:00:00.000Z" dateInTime />
      </I18nextProvider>
    );
    expect(screen.getByRole('article').querySelector('time')?.textContent).toMatch(/^Mar, /);
  });
  it('capitalizes day headings in Spanish', () => {
    mount({ items: [event(1, 1)] }, 'es');
    expect(screen.getByRole('heading', { level: 2, name: /^Mar, / })).toBeTruthy();
  });
  it.each([
    ['es', /^Mar, /],
    ['pt-BR', /^Ter\., /]
  ] as const)('capitalizes the countdown date in %s', (locale, start) => {
    render(
      <I18nextProvider i18n={createI18n(locale)}>
        <MatchCard event={event(1, 1)} asOf="2026-10-18T06:00:00.000Z" variant="next" />
      </I18nextProvider>
    );
    expect(screen.getByRole('article').querySelector('p')?.textContent).toMatch(start);
  });
  it('keeps the whole inviter name beside the pill text', () => {
    const name = 'Maximiliano Bartolomeu de Albuquerque Cavalcanti';
    mount({
      entry: 'my',
      items: [
        {
          ...event(5, 3),
          caller_invitation: {
            id: 'invitation',
            effective_status: 'pending',
            expires_at: '2026-10-20T17:30:00Z',
            inviter_name: name
          }
        }
      ]
    });
    expect(screen.getByText(name).tagName).toBe('SPAN');
    expect(pillTexts(screen.getByRole('article'))[0]).toBe(`${name} invited you`);
  });
});

describe('clubhouse match list structure', () => {
  const at = (id: number, startsAt: string): MatchEventListItem => ({
    ...event(id, 1),
    starts_at: startsAt
  });
  it('orders card content time, venue, details, court, then pills', () => {
    mount({ items: [event(60, 2, 'reserve')] });
    const card = screen.getByRole('article');
    const order = [
      card.querySelector('time')!,
      within(card).getByRole('heading', { level: 3, name: 'Court Central' }),
      within(card).getByText(/€12\.50/),
      card.querySelector('[data-seat]')!,
      within(card).getByRole('list')
    ];
    for (const [index, node] of order.slice(1).entries())
      expect(
        order[index]!.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
  });
  it('groups by event-local day, naming today and tomorrow from the server snapshot', () => {
    const items = [
      at(70, '2026-10-20T08:30:00.000Z'),
      at(71, '2026-10-20T10:00:00.000Z'),
      at(72, '2026-10-21T10:00:00.000Z'),
      at(73, '2026-10-23T10:00:00.000Z')
    ];
    mount({ items, asOf: '2026-10-20T06:00:00.000Z' });
    const [today, tomorrow, later] = screen.getAllByRole('region');
    expect(screen.getAllByRole('region')).toHaveLength(3);
    expect(screen.getByRole('region', { name: 'Today, Tue, Oct 20' })).toBe(today);
    expect(screen.getByRole('region', { name: 'Tomorrow, Wed, Oct 21' })).toBe(tomorrow);
    expect(screen.getByRole('region', { name: 'Fri, Oct 23' })).toBe(later);
    expect(within(today!).getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByText(/\d match/)).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });
  it('keeps day-group heading ids unique when a local date repeats non-consecutively', () => {
    const atZone = (id: number, startsAt: string, timezone: string) => ({
      ...event(id, 0),
      starts_at: startsAt,
      timezone
    });
    mount({
      entry: 'my',
      items: [
        atZone(75, '2026-10-20T10:00:00.000Z', 'Europe/Madrid'),
        atZone(76, '2026-10-20T12:00:00.000Z', 'Pacific/Auckland'),
        atZone(77, '2026-10-20T13:00:00.000Z', 'Europe/Madrid')
      ]
    });
    const ids = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.id);
    const dayIds = ids.filter((id) => id.startsWith('matches-day-'));
    expect(dayIds.length).toBeGreaterThan(1);
    expect(new Set(dayIds).size).toBe(dayIds.length);
  });
  it('renders the segments as one labelled navigation of three keyboard-focusable links', async () => {
    mount({ entry: 'my' });
    const nav = screen.getByRole('navigation', { name: copy.navigationLabel });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      copy.tabs.available,
      copy.tabs.my,
      copy.tabs.past
    ]);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    const user = userEvent.setup();
    // The switcher ends the title row, so it comes before the page views.
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(links[0]);
  });
  it.each([
    ['en', 'No available matches yet.', 'Create the match you want, or check back soon.'],
    [
      'pt-BR',
      'Nenhuma partida disponível ainda.',
      'Crie a partida que você quer ou volte em breve.'
    ],
    ['es', 'Aún no hay partidos disponibles.', 'Crea el partido que quieras o vuelve pronto.']
  ] as const)(
    'renders the empty state of all communities with one create action in %s',
    (locale, title, hint) => {
      mount({}, locale);
      const empty = screen.getByRole('heading', { level: 2, name: title }).parentElement!;
      expect(within(empty).getByText(hint)).toBeTruthy();
      expect(within(empty).getAllByRole('link')).toHaveLength(1);
      expect(within(empty).getByRole('link').getAttribute('href')).toBe('/matches/create');
      expect(within(empty).queryByRole('button')).toBeNull();
    }
  );
  it('lays the actions out as full-width siblings of the venue link', () => {
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchCard
          asOf="2026-10-20T08:00:00Z"
          variant="next"
          dateInTime
          event={{ ...event(76, 4, 'playing'), court_notes: 'Court 3', caller_group_number: 1 }}
          actions={[
            <Button key="decline" variant="secondary" size="sm">
              Decline
            </Button>,
            <Button key="accept" size="sm">
              Accept
            </Button>
          ]}
        />
      </I18nextProvider>
    );
    const card = screen.getByRole('article');
    expect(card.textContent).toContain('Today, in 10 hours');
    expect(card.textContent).toContain('Tue, Oct 20, 8:30 PM');
    // The group is a unit of its own, so it never splits after the court note.
    expect(within(card).getByText('Group 1').parentElement?.textContent).toBe(
      'Court 3\u00a0· Group 1'
    );
    expect(card.textContent).toContain('4/4 playing');
    expect(card.querySelectorAll('[data-seat="self"]')).toHaveLength(1);
    const buttons = within(card).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Decline', 'Accept']);
    for (const button of buttons) expect(button.closest('a')).toBeNull();
  });
  it('names the League for assistive technology on a Ranked pill', () => {
    mount({
      items: [{ ...event(75, 1), competition_status: 'ranked', league_name: 'Spring League' }]
    });
    expect(pillTexts(screen.getByRole('article'))).toContain('Ranked, Spring League');
  });
});

describe('available filters', () => {
  const chip = (name: string) => screen.getByRole('checkbox', { name });
  const lastNavigation = () => mocks.navigate.mock.lastCall![0];
  const chips = () =>
    within(screen.getByRole('group', { name: copy.filters.label })).getAllByRole('checkbox');

  it('draws the four chips in order, only on Available', () => {
    mount({ items: [event(1, 1)] });
    expect(chips().map((item) => item.textContent)).toEqual([
      'My level',
      'Today',
      'Competitive',
      'Friendly'
    ]);
    cleanup();
    mount({ entry: 'my', items: [event(1, 1)] });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
  it('hides My level for a player without a level', () => {
    mount({ chrome: { level: null } });
    expect(screen.queryByRole('checkbox', { name: 'My level' })).toBeNull();
    expect(chips()).toHaveLength(3);
  });
  it('writes the choice to the URL in place, with one match type at a time', async () => {
    mount({ items: [event(1, 1)], filters: { event_type: 'friendly', today: true } });
    expect(chip('Friendly').getAttribute('aria-checked')).toBe('true');
    const user = userEvent.setup();
    await user.click(chip('Competitive'));
    expect(lastNavigation()).toEqual({
      to: '.',
      search: { today: true, type: 'competitive' },
      replace: true,
      resetScroll: false
    });
    await user.click(chip('Today'));
    expect(lastNavigation()).toMatchObject({ search: { today: undefined, type: 'friendly' } });
  });
  it('shows the new choice over the busy old list, then announces what arrived', () => {
    const before = pageData({ items: [event(1, 1)] });
    const view = render(page(before));
    mocks.location.search = { today: true };
    mocks.location.loading = true;
    view.rerender(page(before));
    expect(chip('Today').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('article')).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    mocks.location.loading = false;
    view.rerender(page(pageData({ items: [event(2, 1), event(3, 1)], filters: { today: true } })));
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    expect(screen.getByText('2 matches loaded')).toBeTruthy();
  });
  it('sends the filters and community of the shown list on load more, never the URL', async () => {
    mocks.list.mockResolvedValue({ items: [], next_cursor: null });
    mocks.location.search = { type: 'friendly' };
    mount({
      items: [event(1, 1)],
      cursor: 'next',
      asOf: '2026-01-01T00:00:00.000Z',
      filters: { community_id: clubId, my_level: true, today: true, event_type: 'competitive' }
    });
    await userEvent.setup().click(screen.getByRole('button', { name: copy.loadMore }));
    expect(mocks.list).toHaveBeenCalledExactlyOnceWith({
      data: {
        entry: 'available',
        cursor: 'next',
        limit: 20,
        as_of: '2026-01-01T00:00:00.000Z',
        community_id: clubId,
        my_level: true,
        today: true,
        event_type: 'competitive'
      }
    });
  });
  it('stays on the old list and chips when offline', async () => {
    mount({ items: [event(1, 1)] });
    online(false);
    await userEvent.setup().click(chip('Today'));
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(chip('Today').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(copy.offline)).toBeTruthy();
    expect(screen.getByRole('article')).toBeTruthy();
  });
  it('says one thing about being offline at a time', () => {
    const connect = (value: boolean) => {
      online(value);
      fireEvent(window, new Event(value ? 'online' : 'offline'));
    };
    const current = pageData({ items: [event(1, 1)] });
    const view = mount({ items: [event(1, 1)] });
    // The list is current: only the offline line.
    connect(false);
    expect(screen.getByText(copy.offline)).toBeTruthy();
    expect(screen.queryByText(copy.stale)).toBeNull();
    // A lost read: only the stale notice.
    const lost = pageData({ failed: true });
    lost.list.lost = true;
    view.rerender(page(lost));
    expect(screen.getByText(copy.stale)).toBeTruthy();
    expect(screen.queryByText(copy.offline)).toBeNull();
    connect(true);
    view.rerender(page(current));
    expect(screen.queryByText(copy.stale)).toBeNull();
    expect(screen.queryByText(copy.offline)).toBeNull();
  });
  it('says it is offline when the connection dropped before the page listened', () => {
    online(false);
    mount({ items: [event(1, 1)] });
    expect(screen.getByText(copy.offline)).toBeTruthy();
  });
  it.each([
    ['the first read', true],
    ['only the chrome read', false]
  ])('says it is offline when a mounted tab loses %s', (_, failed) => {
    online(false);
    const lost = pageData(failed ? { failed } : { items: [event(1, 1)] });
    lost.list.lost = true;
    render(page(lost));
    expect(screen.getByText(copy.offline)).toBeTruthy();
    expect(screen.queryByText(copy.stale)).toBeNull();
  });
  it('keeps the old list and restores the chip when the new one is lost offline', () => {
    const view = mount({ items: [event(1, 1)] });
    online(false);
    view.rerender(page(pageData({ failed: true, filters: { today: true } })));
    expect(screen.getByRole('article')).toBeTruthy();
    expect(chip('Today').getAttribute('aria-checked')).toBe('false');
  });
  it('drops the old list when a new choice fails online: it would break the chips', () => {
    const view = mount({ items: [event(1, 1)] });
    view.rerender(page(pageData({ failed: true, filters: { today: true } })));
    expect(screen.queryByRole('article')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain(copy.error);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });
  it.each([
    [{ today: true, my_level: true }, 'No matches today', 'Nothing at your level, 3.82.'],
    [{ today: true }, 'No matches today', 'Nothing open for today.'],
    [{ event_type: 'friendly' as const }, 'No friendly matches', 'No open match fits'],
    [
      { event_type: 'competitive' as const, my_level: true },
      'No competitive matches',
      'Nothing at your level, 3.82.'
    ],
    [{ my_level: true }, 'No matches fit these filters', 'Nothing at your level, 3.82.'],
    [
      { today: true, event_type: 'friendly' as const },
      'No matches fit these filters',
      'Nothing open for today.'
    ]
  ])('explains an empty filtered list %#', (filters, title, body) => {
    mount({ filters });
    expect(screen.getByRole('heading', { level: 2, name: title })).toBeTruthy();
    expect(screen.getByText(body, { exact: false })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.create })).toBeTruthy();
  });
  it('clears the filters, keeps the community and moves focus to the chips', async () => {
    mount({ filters: { community_id: clubId, today: true } });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(lastNavigation()).toMatchObject({ search: { community: clubId }, replace: true });
    expect(document.activeElement).toBe(chips()[0]);
  });
  it('moves focus to the first day once the full list arrives', async () => {
    const view = mount({ filters: { today: true } });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }));
    view.rerender(page(pageData({ items: [event(6, 1)] })));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: /Oct 20/ }));
  });
  it('drops the pending focus move when the full list gets no response', async () => {
    const view = mount({ filters: { today: true } });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }));
    const lost = pageData({ failed: true });
    lost.list.lost = true;
    view.rerender(page(lost));
    view.rerender(page(pageData({ items: [event(6, 1)] })));
    expect(document.activeElement).toBe(chips()[0]);
  });
  it('drops the pending focus move when Clear filters could not navigate', async () => {
    const view = mount({ filters: { today: true } });
    const user = userEvent.setup();
    online(false);
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    online(true);
    await user.click(chip('Today'));
    view.rerender(page(pageData({ items: [event(6, 1)] })));
    expect(document.activeElement).toBe(chip('Today'));
  });
  it.each(
    (['en', 'es', 'pt-BR'] as const).flatMap((locale) =>
      ['Europe/Madrid', 'Pacific/Auckland'].map((zone) => [locale, zone] as const)
    )
  )('hydrates without a mismatch in %s for %s', async (locale, zone) => {
    const data = pageData({
      items: [{ ...event(7, 1), timezone: zone }],
      asOf: '2026-10-20T06:00:00.000Z'
    });
    const tree = page(data, 'available', locale);
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(tree);
    const errors: unknown[] = [];
    const root = await act(async () =>
      hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) })
    );
    expect(errors).toEqual([]);
    act(() => root.unmount());
    container.remove();
  });
  it.each(
    (['en', 'es', 'pt-BR'] as const).flatMap((locale) =>
      ['Europe/Madrid', 'Pacific/Auckland'].map((zone) => [locale, zone] as const)
    )
  )('hydrates My matches without a mismatch in %s for %s', async (locale, zone) => {
    const data = pageData({ asOf: '2026-10-20T06:00:00.000Z' });
    data.list.lead = {
      reply: [{ ...event(8, 1, 'reconfirmation_required'), timezone: zone }],
      next: { ...event(9, 4, 'playing'), timezone: zone, court_notes: 'Court 3' }
    };
    const tree = page(data, 'my', locale);
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(tree);
    expect(container.querySelectorAll('article')).toHaveLength(2);
    const errors: unknown[] = [];
    const root = await act(async () =>
      hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) })
    );
    expect(errors).toEqual([]);
    act(() => root.unmount());
    container.remove();
  });
  it('offers all communities when one community has nothing', async () => {
    mount({ filters: { community_id: clubId } });
    await userEvent.setup().click(screen.getByRole('button', { name: copy.allCommunities }));
    expect(lastNavigation()).toMatchObject({ search: {}, replace: false });
  });
  it.each([
    [{ my_level: true, today: true }, 'Next at your level'],
    [{ today: true }, 'Coming up']
  ])('lists the suggestions of a wider choice %#', (filters, heading) => {
    mount({ filters, suggestions: [event(5, 2)] });
    const section = screen.getByRole('region', { name: heading });
    const row = within(section).getByRole('link', { name: 'Court Central' });
    expect(row.textContent).toContain('Tue, Oct 20, 8:30 PM · 2 places left');
  });
  it('shows an unavailable community and failed memberships as notices', () => {
    mount({ chrome: { unavailable: true } });
    expect(screen.getByText(copy.communityUnavailable)).toBeTruthy();
    cleanup();
    mount({ chrome: { communities: null } });
    expect(screen.getByRole('alert').textContent).toContain(copy.communitiesError);
    expect(noSwitcher()).toBeNull();
  });
  it('hides the switcher for a player without a community', () => {
    mount({ chrome: { communities: [] } });
    expect(noSwitcher()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('switching the community on Matches', () => {
  const answer = (data: MatchesData) => [{ loaderData: data }];
  const sheet = () => screen.findByRole('dialog', { name: en.communitySwitcher.title });
  async function pick(name: string) {
    const user = userEvent.setup();
    await user.click(switcher());
    await user.click(within(await sheet()).getByRole('button', { name }));
  }
  const listBox = () => screen.getByRole('article', { hidden: true }).closest('[aria-busy="true"]');

  it('offers all communities first and hides the old list until the new one is there', async () => {
    let arrive!: (value: unknown) => void;
    mount({ items: [event(1, 1)] });
    router.preloadRoute.mockReturnValue(
      new Promise((resolve) => {
        arrive = resolve;
      })
    );
    await userEvent.setup().click(switcher());
    const rows = within(await sheet()).getAllByRole('button');
    expect(rows.map((row) => row.textContent).slice(0, 2)).toEqual([
      copy.allCommunities,
      'CClub Norte'
    ]);
    await userEvent.setup().click(rows[1]!);
    expect(switcher().textContent).toContain('Club Norte');
    expect(listBox()).not.toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
    await act(async () => arrive(answer(pageData({ filters: { community_id: clubId } }))));
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith({
      to: '/matches',
      search: { community: clubId },
      resetScroll: false
    });
  });

  it.each([
    ['the list failed', pageData({ failed: true }), "Couldn't open Club Norte."],
    ['the chrome is unreadable', { ...pageData({}), chrome: null }, "Couldn't open Club Norte."],
    [
      'the player left it',
      pageData({ chrome: { unavailable: true } }),
      "You're no longer a member of Club Norte. You're still in All communities."
    ]
  ])('keeps the list when %s', async (_name, data, message) => {
    mount({ items: [event(1, 1)] });
    router.preloadRoute.mockResolvedValue(answer(data));
    await pick('Club Norte');
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(listBox()).toBeNull();
  });

  it('hides the list of another community while Back loads', () => {
    const before = pageData({ items: [event(1, 1)] });
    const view = render(page(before));
    mocks.location.search = { community: clubId };
    mocks.location.loading = true;
    view.rerender(page(before));
    expect(listBox()).not.toBeNull();
  });
});
