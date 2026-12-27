/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { Locale } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import * as stylex from '@stylexjs/stylex';
import { styles as buttonStyles } from '../src/components/ui/Button/button.styles';
import { rootStyles } from '../src/root.styles';

const mocks = vi.hoisted(() => ({
  list: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: mocks.invalidate }),
  Link: ({
    children,
    to,
    ...props
  }: {
    children: import('react').ReactNode;
    to: string;
    [key: string]: unknown;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  )
}));
vi.mock('../src/features/matches/matches.functions', () => ({ listMatchEvents: mocks.list }));
import { Button } from '../src/components/ui/Button/Button';
import { MatchCard } from '../src/features/matches/MatchCard';
import { MatchesPage } from '../src/features/matches/MatchesPage';
import type { MatchEventListItem } from '../src/features/matches/match-model';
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
it.each(['en', 'pt-BR', 'es'] as const)(
  'keeps the title and the New action on one header row in %s without a subtitle',
  (locale) => {
    const i18n = createI18n(locale);
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <MatchesPage entry="available" />
      </I18nextProvider>
    );
    const header = container.querySelector('main > header')!;
    expect(header.querySelector('h1')?.textContent).toBe(i18n.t('matches.title'));
    expect(header.querySelector('p')).toBeNull();
    for (const className of stylex.props(rootStyles.pageHeader).className!.split(' '))
      expect(header.classList.contains(className)).toBe(true);
    const action = header.querySelector('a')!;
    expect(action.getAttribute('href')).toBe('/matches/create');
    expect(action.textContent).toBe(i18n.t('matches.new'));
    cleanup();
  }
);
function mount(props: Partial<ComponentProps<typeof MatchesPage>> = {}, locale: Locale = 'en') {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <MatchesPage entry="available" {...props} />
    </I18nextProvider>
  );
}
afterEach(() => {
  cleanup();
  mocks.list.mockReset();
  mocks.invalidate.mockReset();
});

describe('match list surfaces', () => {
  it('offers Retry as a small button inside the error notice', () => {
    mount({ initialError: true });
    const retry = screen.getByRole('button', { name: copy.retry });
    for (const className of stylex.props(buttonStyles.sm).className!.split(' '))
      expect(retry.classList.contains(className)).toBe(true);
  });

  it('keeps a cancelled My Matches card without recruitment or invitation copy', () => {
    mount({
      entry: 'my',
      initialItems: [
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
      initialItems: [{ ...event(1, 1), restriction_enabled: true, min_level: 2.5, max_level: 5 }]
    });
    const card = screen.getByRole('article', { name: 'Court Central' });
    expect(card.textContent).toContain('8:30 PM');
    expect(card.textContent).toContain('Level 2.5–5.0 · ');
    expect(card.textContent).toContain(`${copy.card.pricePerPlayer}: €12.50`);
    expect(card.textContent).toContain('3 more to play');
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
    mount({ initialItems: [event(1, 1), { ...event(2, 1), timezone: 'Europe/Lisbon' }] });
    const [madrid, lisbon] = screen.getAllByRole('article');
    expect(madrid?.textContent).toContain('Europe/Madrid');
    expect(lisbon?.textContent).toContain('Europe/Lisbon');
  });
  it.each([
    ['en', 0, '4 more to play'],
    ['pt-BR', 3, 'Falta 1 para jogar'],
    ['es', 2, 'Faltan 2 para jugar']
  ] as const)('formats seat plurals in %s', (locale, count, expected) => {
    mount({ initialItems: [event(2, count)] }, locale);
    expect(screen.getByRole('article').textContent).toContain(expected);
  });
  it.each([
    ['creator', ['Organizer', 'Competitive']],
    ['playing', ["You're in", 'Competitive']],
    ['reserve', ['Reserve', 'Competitive']],
    ['reserve_not_playing', ['Not playing', 'Competitive']],
    ['reconfirmation_required', ['Reconfirm', 'Competitive']],
    ['invited', ['Invited', 'Competitive']]
  ] as const)('keeps a visible sign for badge %s', (badge, pills) => {
    mount({
      entry: 'my',
      initialItems: [{ ...event(3, 4, badge), caller_is_invited: badge === 'invited' }]
    });
    expect(pillTexts(screen.getByRole('article'))).toEqual(pills);
  });
  it('uses the caller details when the list sends them', () => {
    mount({
      entry: 'my',
      initialItems: [
        {
          ...event(4, 9, 'creator'),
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
    const [reserve, invited] = screen.getAllByRole('article');
    expect(pillTexts(reserve!)).toEqual(['Reserve #3', 'Organizer', 'Competitive']);
    expect(pillTexts(invited!)).toEqual(['Pedro invited you', 'Competitive']);
  });
  it('sets current tab, has no unsupported controls, and only shows load more for a cursor', () => {
    mount({ initialItems: [event(4, 4)], initialCursor: 'next' });
    expect(
      screen.getByRole('link', { name: copy.tabs.available }).getAttribute('aria-current')
    ).toBe('page');
    expect(
      screen.getByRole('link', { name: copy.tabs.my }).getAttribute('aria-current')
    ).toBeNull();
    expect(screen.getByRole('button', { name: copy.loadMore })).toBeTruthy();
    expect(screen.queryByText(/Ranked|League|filter|pay|book/i)).toBeNull();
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
      initialAsOf: '2026-10-19T12:00:00Z',
      initialItems: [approval(10, over)]
    });
    expect(pillTexts(screen.getByRole('article'))).toEqual(pills);
  });
  it('lets Organizer give way to the type on Available', () => {
    mount({
      initialAsOf: '2026-10-19T12:00:00Z',
      initialItems: [{ ...event(11, 4), ...ranked, ...closed, caller_badge: 'creator' as const }]
    });
    expect(pillTexts(screen.getByRole('article'))).toEqual([
      'Registration closed',
      'Competitive',
      'Ranked, Spring League'
    ]);
  });
  it('does not call a full match closed before its cutoff', () => {
    mount({
      initialAsOf: '2026-10-19T12:00:00Z',
      initialItems: [{ ...event(12, 4), maximum_registrations: 4, registration_open: false }]
    });
    const card = screen.getByRole('article');
    expect(card.textContent).toContain('Full');
    expect(card.textContent).not.toContain(copy.detail.registrationClosed);
  });
  it('keeps the approval sentence as the note when its pill does not fit', () => {
    mount({
      initialAsOf: '2026-10-19T12:00:00Z',
      initialItems: [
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
    mount({ initialError: true });
    expect(screen.getByRole('alert').textContent).toContain(copy.error);
    cleanup();
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
    mocks.list.mockRejectedValue(new Error('offline'));
    mount({ initialItems: [event(5, 0)], initialCursor: 'cursor' });
    await userEvent.setup().click(screen.getByRole('button', { name: copy.loadMore }));
    expect(await screen.findByText(copy.offline)).toBeTruthy();
  });
  it('replaces failed loader state when a retry returns events', () => {
    const view = mount({ initialError: true });
    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchesPage entry="available" initialItems={[event(25, 1)]} initialError={false} />
      </I18nextProvider>
    );
    expect(screen.getByRole('article').textContent).toContain('Court Central');
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('recovers pagination when the browser reports reconnection', async () => {
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
    mocks.list.mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    mount({ initialItems: [event(26, 0)], initialCursor: 'cursor' });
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
      mount({ initialItems: [event(1, 4)], initialCursor: 'page-2', initialAsOf: snapshot });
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
      initialItems: [event(1, 4)],
      initialCursor: 'stale-page',
      initialAsOf: staleSnapshot
    });
    fireEvent.click(screen.getByRole('button', { name: copy.loadMore }));
    expect(mocks.list).toHaveBeenCalledExactlyOnceWith({
      data: { entry: 'available', cursor: 'stale-page', limit: 20, as_of: staleSnapshot }
    });

    // Refresh with new loader data: items, cursor AND snapshot install together.
    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchesPage
          entry="available"
          initialItems={[event(50, 8)]}
          initialCursor="fresh-page"
          initialAsOf={freshSnapshot}
        />
      </I18nextProvider>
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
    expect(screen.queryByText('4 more to play')).toBeNull();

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
      data: { entry: 'available', cursor: 'fresh-page', limit: 20, as_of: freshSnapshot }
    });
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: copy.loadMore })).toBeNull();
  });
});

describe('clubhouse match list structure', () => {
  const at = (id: number, startsAt: string): MatchEventListItem => ({
    ...event(id, 1),
    starts_at: startsAt
  });
  it('orders card content time, venue, details, court, then pills', () => {
    mount({ initialItems: [event(60, 2, 'reserve')] });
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
  it('groups Available and My by event-local day, hiding the count of a day that may continue', () => {
    const items = [
      at(70, '2026-10-20T08:30:00.000Z'),
      at(71, '2026-10-20T10:00:00.000Z'),
      at(72, '2026-10-21T10:00:00.000Z')
    ];
    mount({ entry: 'my', initialItems: items });
    const groups = within(screen.getByRole('region', { name: copy.tabs.my })).getAllByRole(
      'region'
    );
    expect(groups).toHaveLength(2);
    expect(within(groups[0]!).getAllByRole('article')).toHaveLength(2);
    expect(within(groups[0]!).getByText('2 matches')).toBeTruthy();
    expect(within(groups[1]!).getByText('1 match')).toBeTruthy();
    cleanup();
    mount({ entry: 'my', initialItems: items, initialCursor: 'more' });
    const open = within(screen.getByRole('region', { name: copy.tabs.my })).getAllByRole('region');
    expect(within(open[0]!).getByText('2 matches')).toBeTruthy();
    expect(within(open[1]!).queryByText(/match/)).toBeNull();
  });
  it('keeps Past flat and ungrouped with level-2 venue headings', () => {
    mount({ entry: 'past', initialItems: [{ ...event(73, 0), is_past: true }] });
    expect(
      within(screen.getByRole('region', { name: copy.tabs.past })).queryByRole('region')
    ).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Court Central' })).toBeTruthy();
  });
  it('shows the local date on ungrouped Past cards', () => {
    mount({ entry: 'past', initialItems: [{ ...event(74, 0), is_past: true }] });
    expect(screen.getByRole('article').textContent).toContain('Oct 20, 8:30 PM');
  });
  it('keeps day-group heading ids unique when a local date repeats non-consecutively', () => {
    const atZone = (id: number, startsAt: string, timezone: string) => ({
      ...event(id, 0),
      starts_at: startsAt,
      timezone
    });
    mount({
      entry: 'my',
      initialItems: [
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
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: copy.new }));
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
    'renders the honest empty state with one create action in %s',
    (locale, title, hint) => {
      mount({}, locale);
      const empty = screen.getByText(title).closest('section')!;
      expect(within(empty).getByText(hint)).toBeTruthy();
      expect(within(empty).getAllByRole('link')).toHaveLength(1);
      expect(within(empty).getByRole('link').getAttribute('href')).toBe('/matches/create');
      expect(screen.queryByRole('button')).toBeNull();
    }
  );
  it('draws no filter controls because the list contract has no filter arguments', () => {
    mount({ initialItems: [event(74, 1)] });
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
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
    expect(card.textContent).toContain('Court 3 · Group 1');
    expect(card.textContent).toContain('4/4 playing');
    expect(card.querySelectorAll('[data-seat="self"]')).toHaveLength(1);
    const buttons = within(card).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Decline', 'Accept']);
    for (const button of buttons) expect(button.closest('a')).toBeNull();
  });
  it('names the League for assistive technology on a Ranked pill', () => {
    mount({
      initialItems: [
        { ...event(75, 1), competition_status: 'ranked', league_name: 'Spring League' }
      ]
    });
    expect(pillTexts(screen.getByRole('article'))).toContain('Ranked, Spring League');
  });
});
