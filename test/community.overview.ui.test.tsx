/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { I18nextProvider } from 'react-i18next';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';

// One router per test: the switch in flight is kept by router.
const mocks = vi.hoisted(() => ({
  router: {} as Record<string, unknown>,
  communityId: 'c1' as string | undefined,
  navigate: vi.fn<(destination: unknown) => Promise<void>>(async () => {}),
  join: vi.fn<(request: unknown) => Promise<unknown>>()
}));
vi.mock('../src/features/community/community.functions', () => ({
  listMyCommunities: () => Promise.reject(new Error('OPERATION_FAILED')),
  joinCommunity: mocks.join
}));
vi.mock('../src/features/community/community-entry.functions', () => ({
  getMyCommunityEntry: vi.fn<() => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    search,
    activeOptions: _activeOptions,
    children,
    ...props
  }: ComponentProps<'a'> & {
    to: string;
    params?: Record<string, string>;
    search?: Record<string, string>;
    activeOptions?: unknown;
  }) => (
    <a
      {...props}
      href={
        to.replace(/\$(\w+)/g, (_, key: string) => params?.[key] ?? '') +
        (search ? `?${new URLSearchParams(search).toString()}` : '')
      }
    >
      {children}
    </a>
  ),
  useLocation: () => '/community/c1',
  useParams: () => ({ communityId: mocks.communityId }),
  useSearch: () => ({}),
  useNavigate: () => mocks.navigate,
  useRouter: () => mocks.router
}));
vi.mock('../src/features/notifications/NotificationBadge', () => ({
  NotificationBadge: () => null
}));
vi.mock('../src/lib/use-route-refresh', () => ({ useRouteRefresh: () => {} }));
vi.mock('../src/features/community/CommunityInbox', () => ({
  CommunityInbox: () => <section aria-label="Community messages" />
}));

import { CommunityHead } from '../src/features/community/CommunityHead';
import { CommunityPending, CommunitySurface } from '../src/features/community/CommunitySurface';
import type { CommunitySurfaceData } from '../src/features/community/community-surface';

afterEach(cleanup);

/** The router the switcher uses; `preloadRoute` is what the destination's loader answered. */
function makeRouter() {
  const state = { location: { pathname: '/community/c1', searchStr: '' } };
  return {
    state,
    invalidate: vi.fn<() => void>(),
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
  mocks.communityId = 'c1';
});

const event = (event_id: string, venue_name: string, starts_at: string) => ({
  event_id,
  venue_name,
  starts_at,
  timezone: 'UTC',
  event_type: 'friendly',
  competition_status: 'unranked',
  visibility: 'community_open',
  status: 'open',
  price_minor: null,
  currency: null,
  restriction_enabled: false,
  min_level: null,
  max_level: null,
  playing_count: 2,
  accepted_count: 2,
  reserve_count: 0,
  group_count: 1,
  maximum_registrations: 8,
  registration_cutoff_at: '2030-01-01T00:00:00Z',
  caller_badge: null,
  caller_invitation: null,
  caller_group_number: null,
  photo_url: null
});

const facts = {
  name: 'Northside Padel',
  description: 'After-work padel and weekend games.',
  city_label: 'Madrid',
  visibility: 'public',
  join_policy: 'instant',
  role: 'member',
  member_count: 248,
  active_this_week: 18,
  upcoming_count: 3,
  pending_count: null
};

const ready = (overrides: Record<string, unknown> = {}) => ({
  view: 'overview',
  status: 'ready',
  selected: { id: 'c1', name: 'Northside Padel' },
  communities: [],
  my_communities: [],
  unread: 0,
  facts,
  role: 'member',
  pending: null,
  upcoming: {
    asOf: '2026-10-19T09:00:00Z',
    items: [
      event('e1', 'Padel Indoor', '2026-10-20T10:30:00Z'),
      event('e2', 'Club Norte', '2026-10-21T12:00:00Z')
    ]
  },
  members: { total: 86, self: { position: 4, movement: 2 } },
  league: {
    status: 'ok',
    id: 'l1',
    name: 'Autumn League',
    players: 12,
    unplayed: false,
    self: { position: 2, wins: 6, losses: 2, draws: 1 }
  },
  busiest: '2026-08',
  inbox: { items: [], error: false },
  activity: { status: 'empty' },
  ...overrides
});

const admin = (overrides: Record<string, unknown> = {}) =>
  ready({
    role: 'admin',
    pending: 3,
    facts: { ...facts, role: 'admin', visibility: 'private', pending_count: 3 },
    ...overrides
  });

function view(data: unknown, locale: 'en' | 'es' | 'pt-BR' = 'en') {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      {/* Only the fields the page reads. */}
      {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion */}
      <CommunitySurface data={data as CommunitySurfaceData} view="overview" />
    </I18nextProvider>
  );
}

const mount = (overrides: Record<string, unknown> = {}) => view(ready(overrides));

const region = (name: string) => within(screen.getByRole('region', { name }));
const hrefs = (scope: { getAllByRole: typeof screen.getAllByRole }) =>
  scope.getAllByRole('link').map((link) => link.getAttribute('href'));

describe('community head', () => {
  const clubs = [
    { id: 'c1', name: 'Northside Padel' },
    { id: 'c2', name: 'Southside' }
  ];

  it('has one heading, the community name, which is also the switcher', () => {
    mount({ communities: clubs });
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]!.getAttribute('aria-label')).toBe('Northside Padel');
    expect(
      within(headings[0]!).getByRole('button', { name: 'Northside Padel, switch community' })
    ).toBeTruthy();
    const tabs = screen.getByRole('navigation', { name: 'Community sections' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Overview', 'Ranking', 'Leagues']);
  });

  it('keeps the head and tabs while a tab loads', () => {
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <CommunityPending view="ranking" />
      </I18nextProvider>
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Ranking' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('status')).toBeTruthy();
  });
});

describe('switching the community on Community', () => {
  const clubs = [
    { id: 'c1', name: 'Northside Padel' },
    { id: 'c2', name: 'Southside' }
  ];
  const answered = (extra: Record<string, unknown> = {}) => [
    { loaderData: { status: 'ready', selected: clubs[1], ...extra } }
  ];
  async function pick() {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /, switch community$/ }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Southside' })
    );
  }

  it('stays on the tab of one community', async () => {
    mount({ communities: clubs });
    router.preloadRoute.mockResolvedValue(answered());
    await pick();
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith({
      to: '/community/$communityId',
      params: { communityId: 'c2' }
    });
  });

  it('keeps the index address where the head is on it', async () => {
    mocks.communityId = undefined;
    mount({ communities: clubs });
    router.preloadRoute.mockResolvedValue(answered());
    await pick();
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith({
      to: '/community',
      search: { community: 'c2' }
    });
  });

  it.each([
    ['ok', { to: '/community/$communityId/ranking', search: { by: 'league' } }],
    ['empty', { to: '/community/$communityId/ranking' }]
  ])('keeps "by league" only with an active league: %s', async (league, destination) => {
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <CommunityHead
          view="ranking"
          communityId="c1"
          name="Northside Padel"
          communities={clubs}
          unread={0}
          by="league"
        />
      </I18nextProvider>
    );
    router.preloadRoute.mockResolvedValue(
      answered({
        view: 'ranking',
        ranking: { status: 'ok', value: { league: { status: league } } }
      })
    );
    await pick();
    const [to] = router.navigate.mock.calls[0]!;
    expect(to).toEqual({ ...destination, params: { communityId: 'c2' } });
  });

  it.each([
    ['failed', { status: 'error' }, "Couldn't open Southside."],
    ['denied', { status: 'denied' }, "You're no longer a member of Southside."],
    ['refused', { refused: 'LEAGUE_FORBIDDEN' }, "You're no longer a member of Southside."]
  ])('keeps the community on screen when the answer is %s', async (_name, data, message) => {
    mount({ communities: clubs });
    router.preloadRoute.mockResolvedValue([{ loaderData: data }]);
    await pick();
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, hidden: true }).getAttribute('aria-label')).toBe(
      'Northside Padel'
    );
  });

  it('names the new community at once and hides the old content', async () => {
    const { container } = mount({ communities: clubs });
    router.preloadRoute.mockReturnValue(new Promise(() => {}));
    await pick();
    expect(screen.getByRole('heading', { level: 1 }).getAttribute('aria-label')).toBe('Southside');
    expect(container.querySelector('#community-places')?.closest('[aria-busy]')).not.toBeNull();
  });
});

describe('member view (frame Ex7RD)', () => {
  it('shows the parts in order, each a labelled region under one heading', () => {
    mount();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen
        .getAllByRole('region')
        .map((node) => node.getAttribute('aria-label') ?? node.getAttribute('aria-labelledby'))
    ).toEqual([
      'About this community',
      'community-upcoming',
      'community-places',
      'home-activity-heading'
    ]);
    const about = region('About this community');
    expect(about.getByText(facts.description)).toBeTruthy();
    expect(about.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Public',
      'Madrid'
    ]);
    expect(about.getAllByRole('definition').map((node) => node.textContent)).toEqual([
      '248',
      '18',
      '3'
    ]);
  });

  it('links two matches, all matches of this community, and the places', () => {
    mount();
    const upcoming = region('Upcoming matches');
    expect(upcoming.getAllByRole('article')).toHaveLength(2);
    expect(upcoming.getByRole('link', { name: 'All matches' }).getAttribute('href')).toBe(
      '/matches?community=c1'
    );
    const places = region('Your place here');
    expect(hrefs(places)).toEqual([
      '/community/c1/ranking',
      '/community/c1/leagues/l1',
      '/community/c1/statistics'
    ]);
    for (const text of [
      '4th of 86 by level',
      'Up 2 places',
      '2nd of 12 in Autumn League',
      '6 won, 2 lost, 1 drawn',
      'Community statistics',
      'August was the busiest month'
    ])
      expect(places.getByText(text)).toBeTruthy();
    // Creating a match is the button of the tab bar.
    expect(screen.queryByRole('link', { name: 'Create match' })).toBeNull();
  });

  it('has no trace of administration', () => {
    const { container } = mount();
    expect(container.innerHTML).not.toMatch(/\/admin|\/repairs/);
    expect(container.textContent).not.toMatch(/Admin|Run the community|want to join/);
  });

  it.each([
    ['pt-BR' as const, 'Agosto foi o mês mais movimentado', '4º de 86 por nível'],
    ['es' as const, 'Agosto fue el mes con más partidos', '4.º de 86 por nivel']
  ])('words the places in %s', (locale, month, place) => {
    view(ready(), locale);
    expect(screen.getByText(month)).toBeTruthy();
    expect(screen.getByText(place)).toBeTruthy();
  });
});

describe('missing values', () => {
  it('leaves out what it does not have and never says unavailable', () => {
    const { container } = mount({
      facts: {
        ...facts,
        description: null,
        city_label: null,
        active_this_week: 0,
        upcoming_count: 0
      },
      upcoming: { asOf: '2026-10-19T09:00:00Z', items: [] },
      members: { total: 86, self: null },
      league: { status: 'none' },
      busiest: null
    });
    const about = region('About this community');
    expect(about.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Public',
      '248 members'
    ]);
    expect(about.queryByRole('definition')).toBeNull();
    const places = region('Your place here');
    expect(places.getByText('Not ranked yet')).toBeTruthy();
    expect(places.getByText('Play a competitive match to get your place.')).toBeTruthy();
    expect(hrefs(places)).toEqual(['/community/c1/ranking', '/community/c1/statistics']);
    expect(container.textContent).not.toMatch(/unavailable|—/i);
  });

  it('offers a match to plan when none is coming, without an invite for a member', () => {
    mount({ upcoming: { asOf: '2026-10-19T09:00:00Z', items: [] } });
    const upcoming = region('Upcoming matches');
    expect(upcoming.getByRole('heading', { level: 3, name: 'No match planned yet' })).toBeTruthy();
    expect(hrefs(upcoming)).toEqual(['/matches/create?communityId=c1']);
  });

  it.each([
    [
      {
        status: 'ok',
        id: 'l1',
        name: 'Autumn League',
        players: 2,
        unplayed: true,
        self: { position: 1, wins: 0, losses: 0, draws: 0 }
      },
      'Everyone starts at zero'
    ],
    [
      { status: 'ok', id: 'l1', name: 'Autumn League', players: 2, unplayed: false, self: null },
      "You are not in this League's standings yet."
    ]
  ])('names the League without a place', (league, note) => {
    mount({ league });
    const row = region('Your place here').getByRole('link', { name: 'Autumn League' });
    expect(row.textContent).toContain(note);
  });
});

describe('admin view (frame ZkM7i)', () => {
  it('puts the requests first, then the same parts and the five admin rows', () => {
    view(admin());
    const requests = region('Join requests').getByRole('link', { name: '3 people want to join' });
    expect(requests.getAttribute('href')).toBe('/community/c1/admin/requests');
    expect(screen.getAllByRole('region')[0]!.getAttribute('aria-label')).toBe('Join requests');
    expect(
      region('About this community')
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['Private', 'Madrid', 'Admin']);
    expect(region('Your place here').getByText('4th of 86 by level')).toBeTruthy();
    expect(hrefs(region('Run the community'))).toEqual([
      '/community/c1/admin/members',
      '/community/c1/admin/venues',
      '/community/c1/admin/settings',
      '/community/c1/admin/audit',
      '/community/c1/repairs'
    ]);
    expect(screen.queryByRole('link', { name: 'Community settings' })).toBeNull();
  });

  it('hides the request row at zero and counts one person', () => {
    view(admin({ pending: 0 }));
    expect(screen.queryByRole('region', { name: 'Join requests' })).toBeNull();
    cleanup();
    view(admin({ pending: 1 }));
    expect(
      region('Join requests').getByRole('link', { name: '1 person wants to join' })
    ).toBeTruthy();
  });

  it('adds the invite to the empty state of a private community', () => {
    view(admin({ upcoming: { asOf: '2026-10-19T09:00:00Z', items: [] } }));
    expect(hrefs(region('Upcoming matches'))).toEqual([
      '/community/c1/admin/members',
      '/matches/create?communityId=c1'
    ]);
  });
});

describe('a part that did not load', () => {
  it('fails alone, with a way to try again in its place', async () => {
    const user = userEvent.setup();
    const { container } = mount({
      facts: null,
      upcoming: null,
      members: null,
      league: { status: 'failed' },
      busiest: null,
      activity: { status: 'error' }
    });
    for (const title of [
      "The community details didn't load",
      "Upcoming matches didn't load",
      "Recent activity didn't load"
    ])
      expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    const places = region('Your place here');
    const retry = places.getByRole('button', { name: "Your place by level didn't load" });
    expect(places.getByRole('button', { name: "Your league place didn't load" })).toBeTruthy();
    expect(places.getByRole('link', { name: 'Community statistics' })).toBeTruthy();
    expect(container.textContent).not.toMatch(/unavailable/i);
    await user.click(retry);
    expect(router.invalidate).toHaveBeenCalled();
  });

  it('keeps the messages while there is one to read or they failed', () => {
    mount();
    expect(screen.queryByRole('region', { name: 'Community messages' })).toBeNull();
    cleanup();
    mount({ inbox: { items: [{}], error: false } });
    expect(screen.getByRole('region', { name: 'Community messages' })).toBeTruthy();
    cleanup();
    mount({ inbox: { items: null, error: true } });
    expect(screen.getByRole('region', { name: 'Community messages' })).toBeTruthy();
  });
});

describe('a community the player is no longer in', () => {
  it('explains it without a name and offers the switcher', () => {
    view({ status: 'denied', communities: [{ id: 'c2', name: 'Southside' }], unread: 0 });
    expect(screen.getByRole('heading', { level: 1, name: 'Community' })).toBeTruthy();
    const switcher = screen.getByRole('button', { name: 'Switch community' });
    // An icon, not the first letter of "Switch community".
    expect(switcher.firstElementChild?.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('href')).toBe('/community');
  });
});

describe('no community (frame aEFil)', () => {
  const open = {
    id: 'p1',
    name: 'Padel Collective',
    city_label: 'Madrid',
    member_count: 120,
    join_policy: 'instant',
    relation: 'none'
  };
  const none = (overrides: Record<string, unknown> = {}) => ({
    view: 'overview',
    status: 'empty',
    unread: 0,
    my_communities: [],
    suggestions: [open, { ...open, id: 'p2', name: 'Raqueta Madrid' }],
    inbox: { items: [], error: false },
    ...overrides
  });

  it('has a plain title without tabs, and both ways in', () => {
    view(none());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Community');
    expect(screen.queryByRole('navigation', { name: 'Community sections' })).toBeNull();
    const intro = region('Find your people');
    expect(intro.getByRole('link', { name: 'Find one' }).getAttribute('href')).toBe(
      '/community/find'
    );
    expect(intro.getByRole('link', { name: 'Start one' }).getAttribute('href')).toBe(
      '/community/find?view=create'
    );
    const suggested = region('You can join these now');
    expect(suggested.getByRole('link', { name: 'See all' })).toBeTruthy();
    expect(suggested.getAllByRole('button')).toHaveLength(2);
  });

  it('puts an invitation and a request first, each opening its screen', () => {
    view(
      none({
        my_communities: [
          { id: 'r1', name: 'Asked Club', relation: 'requested', since: '2026-10-01', days_ago: 2 },
          {
            id: 'i1',
            name: 'Invited Club',
            relation: 'invited',
            inviter_name: 'Ana',
            since: '2026-10-01',
            expires_at: '2026-10-08'
          }
        ]
      })
    );
    expect(screen.getAllByRole('region')[0]!.getAttribute('aria-label')).toBe('Not in yet');
    expect(hrefs(region('Not in yet'))).toEqual(['/community/i1/join', '/community/r1/join']);
  });

  it('opens the community a player joins here, because it is the first', async () => {
    const user = userEvent.setup();
    mocks.join.mockResolvedValue({ community_id: 'p1', status: 'active' });
    view(none());
    await user.click(screen.getByRole('button', { name: 'Join Padel Collective' }));
    await vi.waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/community/$communityId',
        params: { communityId: 'p1' }
      })
    );
  });

  it('says which part did not load', () => {
    view(none({ suggestions: null, my_communities: null }));
    expect(screen.getByRole('heading', { name: "Your communities didn't load" })).toBeTruthy();
    expect(screen.getByRole('heading', { name: "Open communities didn't load" })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Find one' })).toBeTruthy();
  });
});
