/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type {
  HomeAction,
  HomeData,
  HomeLevelTrend,
  HomeLineUpPlayer,
  HomeNextMatch
} from '../src/features/home/home-contracts';

// One router per test: the switch in flight is kept by router.
const mocks = vi.hoisted(() => ({ router: {} as Record<string, unknown> }));
const listMyCommunities = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
vi.mock('../src/features/community/community.functions', () => ({ listMyCommunities }));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => mocks.router,
  Link: ({ children, to, params, search, ...rest }: any) => (
    <a
      href={String(to)
        .replace('$eventId', params?.eventId ?? '')
        .replace('$communityId', params?.communityId ?? '')
        .replace('$leagueId', params?.leagueId ?? '')
        .replace('$playerId', params?.playerId ?? '')}
      data-search={search ? JSON.stringify(search) : undefined}
      {...rest}
    >
      {children}
    </a>
  )
}));
vi.mock('../src/features/notifications/NotificationBadge', () => ({
  NotificationBadge: ({ count }: { count: number | null }) => (
    <span data-testid="badge">{count === null ? 'unknown' : String(count)}</span>
  )
}));

import { HomeDashboard } from '../src/features/home/HomeDashboard';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const EVENT = '00000000-0000-4000-8000-0000000000e1';
const NEXT_MATCH: HomeNextMatch = {
  event_id: EVENT,
  venue_name: 'Centre Court',
  starts_at: '2030-06-02T01:30:00.000Z',
  timezone: 'America/Sao_Paulo',
  community_name: 'Alpha Club',
  caller_badge: 'playing',
  playing_count: 5,
  more_needed: 3,
  competition_status: 'ranked',
  duration_minutes: 90,
  court_notes: null,
  maps_url: 'https://maps.google.com/maps/place/home',
  group_count: 1,
  maximum_registrations: null,
  accepted_count: 5,
  reserve_count: 1,
  event_type: 'friendly',
  line_up: { status: 'not_registered' }
};

function home(overrides: Partial<HomeData> = {}): HomeData {
  return {
    asOf: '2030-06-01T12:00:00.000Z',
    my_communities: null,
    communities: {
      status: 'ok',
      value: [
        { id: A, name: 'Alpha Club' },
        { id: B, name: 'Beta Club' }
      ]
    },
    selection: { selectedId: A, requestedUnavailable: false },
    matches: {
      status: 'ok',
      value: {
        next: NEXT_MATCH,
        available: []
      }
    },
    actions: {
      status: 'ok',
      value: {
        partial: false,
        items: [
          {
            kind: 'result_review',
            event_id: EVENT,
            venue_name: 'Centre Court',
            starts_at: '2030-05-30T18:00:00.000Z',
            timezone: 'UTC',
            count: 2,
            review: null,
            deadline_at: null
          }
        ]
      }
    },
    ranking: {
      status: 'ok',
      value: {
        skill: {
          status: 'ok',
          value: { status: 'ranked', position: 2, rankedMembers: 10, movement: { state: 'new' } }
        },
        league: {
          status: 'ok',
          value: {
            league_id: '00000000-0000-4000-8000-0000000000c1',
            name: 'Summer League',
            activeCount: 2,
            activeCountExact: true,
            top: [{ display_name: 'Ana', position: 1, wins: 3, losses: 0, isSelf: false }],
            self: {
              display_name: 'Me',
              position: 4,
              wins: 1,
              losses: 2,
              isSelf: true
            },
            movement: { state: 'up', places: 2 }
          }
        }
      }
    },
    activity: {
      status: 'ok',
      value: [
        {
          kind: 'rating',
          at: '2030-05-20T00:00:00.000Z',
          scope: 'global',
          event_id: EVENT,
          delta: 0.25,
          level: 3.4,
          reliability: 50
        }
      ]
    },
    timezone: 'Europe/Madrid',
    places: { status: 'unavailable' },
    open_matches: null,
    member_count: null,
    unread: 3,
    ...overrides
  };
}

function view(
  data: HomeData | null,
  props: Partial<Parameters<typeof HomeDashboard>[0]> = {},
  locale: 'en' | 'pt-BR' | 'es' = 'en'
) {
  const onRetry = vi.fn<() => void>();
  const ui = (next: HomeData | null) => (
    <I18nextProvider i18n={createI18n(locale)}>
      <HomeDashboard home={next} playerId="me" displayName="Thiago" onRetry={onRetry} {...props} />
    </I18nextProvider>
  );
  const result = render(ui(data));
  return {
    ...result,
    onRetry,
    rerenderWith: (next: HomeData | null) => result.rerender(ui(next))
  };
}

/** The router the switcher uses; `answer` is what the next preload reads. */
function makeRouter() {
  const state = { location: { pathname: '/dashboard', searchStr: '' } };
  return {
    state,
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
  listMyCommunities.mockRejectedValue(new Error('OPERATION_FAILED'));
});
afterEach(cleanup);

const switcher = () => screen.getByRole('button', { name: /, switch community$/ });

/** Opens the sheet and taps a community; the reply is what the new page's loader answered. */
async function switchTo(name: string, reply: Promise<HomeData | null>) {
  router.preloadRoute.mockReturnValueOnce(reply.then((data) => [{ loaderData: { home: data } }]));
  const user = userEvent.setup();
  await user.click(switcher());
  await user.click(
    within(await screen.findByRole('dialog', { name: 'Your communities' })).getByRole('button', {
      name
    })
  );
}

describe('Home dashboard', () => {
  const level = { display_level: 3.82, reliability_percent: 76 };
  const trend = (last_delta: number | null, levels = [3.4, 3.6, 3.82]): HomeLevelTrend => ({
    sampled: false,
    last_delta,
    points: levels.map((display_level, index) => ({
      ordinal: index + 1,
      kind: 'match',
      event_id: EVENT,
      game_group_id: EVENT,
      played_at: '2030-05-20T00:00:00.000Z',
      display_level
    }))
  });
  const withNext = (next: Partial<HomeNextMatch>, rest: Partial<HomeData> = {}) =>
    home({
      matches: { status: 'ok', value: { available: [], next: { ...NEXT_MATCH, ...next } } },
      ...rest
    });
  const player = (
    display_name: string | null,
    value: number | null,
    extra: Partial<HomeLineUpPlayer> = {}
  ): HomeLineUpPlayer => ({
    display_name,
    level: value,
    is_provisional: false,
    is_self: false,
    pair: null,
    ...extra
  });
  const group = (
    pairs: boolean,
    levels: (number | null)[] = [3.82, 3.78, 3.55, 4.05]
  ): HomeNextMatch['line_up'] => ({
    status: 'playing',
    group: 1,
    players: [
      player('Pedro Lima', levels[2]!, { pair: pairs ? 'team_b' : null }),
      player('Ana Martin', levels[1]!, { pair: pairs ? 'team_a' : null }),
      player('Carlos Diaz', levels[3]!, { pair: pairs ? 'team_b' : null }),
      player('Thiago Reis', levels[0]!, { is_self: true, pair: pairs ? 'team_a' : null })
    ]
  });
  const noMatch = (rest: Partial<HomeData> = {}) =>
    home({
      matches: { status: 'ok', value: { next: null, available: [] } },
      actions: { status: 'empty' },
      places: { status: 'empty' },
      ...rest
    });
  const place = (event_id: string, venue_name: string, count: number | null) => ({
    event_id,
    venue_name,
    starts_at: '2030-06-08T10:00:00.000Z',
    timezone: 'Europe/Madrid',
    seats: count === null ? null : { count }
  });
  const region = (name: string) => screen.getByRole('region', { name });
  const nextCard = () => screen.getByRole('article');

  it('orders labelled regions under the header and the only h1', () => {
    view(home(), { level });
    const root = document.getElementById('home-top')!;
    const [header, content] = Array.from(root.children);
    expect(header?.contains(screen.getByTestId('badge'))).toBe(true);
    expect(screen.getByTestId('badge').textContent).toBe('3');
    expect(header?.textContent).toContain('Padel Friend');
    // The community's sections sit in a box of their own, which takes no place in the column.
    const [greeting, ...sections] = Array.from(content!.children).flatMap((child) =>
      child.tagName === 'DIV' && child !== content!.firstElementChild
        ? Array.from(child.children)
        : [child]
    );
    expect(greeting?.contains(screen.getByRole('heading', { level: 1 }))).toBe(true);
    expect(greeting?.contains(switcher())).toBe(true);
    expect(sections).toEqual([
      region('Next match'),
      region('Needs your attention'),
      region('Your level')
    ]);
    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: /Ranking|Recent activity/ })).toBeNull();
    expect(document.getElementById('home-profile')).toBeNull();
    expect(document.getElementById('home-community')).toBeNull();
  });

  it.each([
    // 04:00, 05:00, 11:59, 12:00, 18:59 and 19:00 in Madrid (UTC+2).
    ['2030-06-01T02:00:00.000Z', 'Evening, Thiago'],
    ['2030-06-01T03:00:00.000Z', 'Morning, Thiago'],
    ['2030-06-01T09:59:00.000Z', 'Morning, Thiago'],
    ['2030-06-01T10:00:00.000Z', 'Afternoon, Thiago'],
    ['2030-06-01T16:59:00.000Z', 'Afternoon, Thiago'],
    ['2030-06-01T17:00:00.000Z', 'Evening, Thiago']
  ])('greets by the community clock at %s', (asOf, title) => {
    view(home({ asOf }));
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
  });

  it('dates the greeting in the community zone, past the UTC midnight', () => {
    view(home({ asOf: '2030-06-01T23:30:00.000Z' }));
    expect(document.querySelector('time')?.textContent).toBe('Sunday, June 2');
  });

  it('falls back to the UTC day and a plain greeting without a community zone', () => {
    view(home({ timezone: null }));
    expect(screen.getByRole('heading', { level: 1, name: 'Hello, Thiago' })).toBeTruthy();
    expect(document.querySelector('time')?.textContent).toBe('Saturday, June 1 · UTC');
    expect(document.querySelector('time')?.getAttribute('datetime')).toBe(home().asOf);
  });

  it('uses the Home title without a name and no switcher without communities', () => {
    view(home({ communities: { status: 'empty' } }), { displayName: null });
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /switch community/ })).toBeNull();
  });

  it('renders the community pill with an initial avatar and the selected name', () => {
    view(home());
    const pill = switcher();
    expect(pill.textContent).toContain('Alpha Club');
    expect(pill.querySelector('[aria-hidden="true"]')?.textContent).toBe('A');
  });

  it('shows the planned match with its own time zone, actions and directions', () => {
    view(withNext({ court_notes: 'Court 3' }));
    const article = screen.getByRole('article', { name: 'Centre Court' });
    // 01:30Z on 2 June is the evening of 1 June in the match's zone, 13 hours ahead.
    expect(within(article).getByText('Today, in 13 hours')).toBeTruthy();
    expect(article.querySelector('time')?.textContent).toBe('10:30 PM');
    expect(within(article).getByText('GMT-3')).toBeTruthy();
    // The count is a unit of its own, so it moves to the next line whole.
    const count = within(article).getByText('6 players confirmed');
    expect(count.parentElement?.textContent).toBe('Court 3\u00a0· 6 players confirmed');
    expect(within(article).getByRole('link', { name: 'Open match' }).getAttribute('href')).toBe(
      `/matches/${EVENT}`
    );
    const directions = within(article).getByRole('link', {
      name: 'Directions to Centre Court (opens in a new tab)'
    });
    expect(directions.getAttribute('href')).toBe(NEXT_MATCH.maps_url);
    expect(directions.getAttribute('target')).toBe('_blank');
    expect(directions.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('link', { name: 'All matches' }).getAttribute('href')).toBe('/matches');
  });

  it.each([
    ['2030-06-01T12:00:20.000Z', 'Today, in 1 minute'],
    ['2030-06-01T12:45:00.000Z', 'Today, in 45 minutes'],
    ['2030-06-01T21:00:00.000Z', 'Today, in 9 hours'],
    ['2030-06-02T09:00:00.000Z', 'Tomorrow, in 21 hours'],
    ['2030-06-02T12:00:00.000Z', 'Sun, Jun 2, tomorrow'],
    ['2030-06-22T12:00:00.000Z', 'Sat, Jun 22, in 21 days']
  ])('words the time left until %s', (starts_at, line) => {
    view(withNext({ starts_at, timezone: 'UTC' }));
    expect(within(nextCard()).getByText(line)).toBeTruthy();
  });

  it('counts calendar days across a daylight saving change', () => {
    // Madrid moves its clocks forward on 31 March 2030; the match is two calendar days ahead.
    view(
      withNext(
        { starts_at: '2030-04-01T08:00:00.000Z', timezone: 'Europe/Madrid' },
        { asOf: '2030-03-30T09:00:00.000Z' }
      )
    );
    expect(within(nextCard()).getByText('Mon, Apr 1, in 2 days')).toBeTruthy();
    expect(within(nextCard()).queryByText(/GMT|CEST/)).toBeNull();
  });

  it('shows the court, the caller first on the left, and the balance when pairs are set', () => {
    view(withNext({ line_up: group(true) }));
    const mine = within(nextCard()).getByRole('list', { name: 'Your side' });
    const theirs = within(nextCard()).getByRole('list', { name: 'Other side' });
    expect(
      within(mine)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['You, level 3.82', 'Ana Martin, level 3.78']);
    expect(
      within(theirs)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['Pedro Lima, level 3.55', 'Carlos Diaz, level 4.05']);
    expect(within(nextCard()).getByText('Even match: both pairs average 3.80')).toBeTruthy();
    const groupUnit = within(nextCard()).getByText('Group 1');
    expect(groupUnit.parentElement?.textContent).toBe('Group 1\u00a0· 4/4 playing');
    expect(within(nextCard()).getByText('4/4 playing').tagName).toBe('SPAN');
  });

  it('states both averages for uneven pairs and no balance with a missing level', () => {
    view(withNext({ line_up: group(true, [4, 4, 3, 3]) }));
    expect(within(nextCard()).getByText('Pairs average 4.00 and 3.00')).toBeTruthy();
    cleanup();
    view(withNext({ line_up: group(true, [4, null, 3, 3]) }));
    expect(within(nextCard()).queryByText(/average/)).toBeNull();
  });

  it('states both averages of an even match when they differ', () => {
    view(withNext({ line_up: group(true, [3.8, 3.8, 3.7, 3.7]) }));
    expect(within(nextCard()).getByText('Even match: pairs average 3.80 and 3.70')).toBeTruthy();
  });

  it('shows four players in a row, not a court, without pairs', () => {
    view(withNext({ line_up: group(false) }));
    const players = within(nextCard()).getByRole('list', { name: 'Players in your group' });
    expect(
      within(players)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['TRYou3.82', 'PLPedro3.55', 'AMAna3.78', 'CDCarlos4.05']);
    expect(within(nextCard()).queryByRole('list', { name: 'Your side' })).toBeNull();
    expect(within(nextCard()).queryByText(/average/)).toBeNull();
  });

  it('tells a waiting player whether their group is still filling', () => {
    view(withNext({ line_up: { status: 'reserve', position: 2 } }));
    expect(within(nextCard()).getByText('Your group is filling')).toBeTruthy();
    expect(within(nextCard()).queryByText(/reserve list/)).toBeNull();
  });

  it('shows the reserve place, and nothing when not registered or unavailable', () => {
    view(withNext({ line_up: { status: 'reserve', position: 2 }, maximum_registrations: 7 }));
    expect(within(nextCard()).getByText("You're on the reserve list, place 2")).toBeTruthy();
    for (const status of ['not_registered', 'unavailable'] as const) {
      cleanup();
      view(withNext({ line_up: { status } }));
      expect(within(nextCard()).queryByRole('list')).toBeNull();
      expect(within(nextCard()).queryByText(/reserve list/)).toBeNull();
      expect(within(nextCard()).getByRole('link', { name: 'Open match' })).toBeTruthy();
    }
  });

  it('shows the Ranked pill only for a ranked match', () => {
    view(withNext({ competition_status: 'ranked' }));
    expect(within(nextCard()).getByText('Ranked')).toBeTruthy();
    for (const status of ['unranked', null] as const) {
      cleanup();
      view(withNext({ competition_status: status }));
      expect(within(nextCard()).queryByText('Ranked')).toBeNull();
    }
  });

  it('offers to find a match when there are open places', () => {
    view(
      noMatch({
        places: {
          status: 'ok',
          value: [place(EVENT, 'North Club', 2), place(B, 'Arena', 1)]
        },
        open_matches: { count: 5, exact: true }
      })
    );
    expect(within(nextCard()).getByRole('heading', { name: 'Your court is waiting' })).toBeTruthy();
    expect(within(nextCard()).getByText('5 matches have a place at your level.')).toBeTruthy();
    expect(
      within(nextCard()).getByRole('link', { name: 'Find a match' }).getAttribute('href')
    ).toBe('/matches');
    const rows = within(region('Places at your level')).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toBe('North ClubSat, Jun 8, 12:00 PM · 2 places left');
    expect(rows[1]!.textContent).toContain('1 place left');
  });

  it.each([
    ['en', '4 places left', '1 place left'],
    ['es', 'quedan 4 plazas', 'queda 1 plaza'],
    ['pt-BR', '4 vagas', '1 vaga']
  ] as const)('says in %s how many places a match has left', (locale, many, one) => {
    view(
      noMatch({
        places: { status: 'ok', value: [place(EVENT, 'North Club', 4), place(B, 'Arena', 1)] }
      }),
      {},
      locale
    );
    const rows = screen.getAllByText(/ · /);
    expect(rows.map((row) => row.textContent?.split(' · ')[1])).toEqual([many, one]);
  });

  it.each([
    ['en', 'There are matches with a place at your level.'],
    ['es', 'Hay partidos con sitio para tu nivel.'],
    ['pt-BR', 'Há partidas com vaga no seu nível.']
  ] as const)('gives no number in %s when the count is incomplete', (locale, sentence) => {
    view(
      noMatch({
        places: { status: 'ok', value: [place(EVENT, 'North Club', 2)] },
        open_matches: { count: 60, exact: false }
      }),
      {},
      locale
    );
    expect(within(nextCard()).getByText(sentence)).toBeTruthy();
  });

  it('tells a reserve left out at the cutoff that they are not playing', () => {
    view(withNext({ line_up: { status: 'not_playing' } }));
    expect(within(nextCard()).getByText('Not playing')).toBeTruthy();
    expect(within(nextCard()).queryByText(/reserve list/)).toBeNull();
  });

  it('does not promise a place in a match with room only in reserve', () => {
    view(
      noMatch({
        places: { status: 'ok', value: [place(EVENT, 'North Club', null)] },
        open_matches: { count: 0, exact: true }
      })
    );
    expect(within(nextCard()).getByRole('heading', { name: 'No match planned yet' })).toBeTruthy();
    expect(region('Places at your level').textContent).not.toContain('left');
  });

  it('offers to create a match, naming the real member count only when known', () => {
    view(noMatch({ member_count: 24 }));
    expect(
      within(nextCard()).getByText('Pick a day and invite the group. 24 people play here.')
    ).toBeTruthy();
    expect(within(nextCard()).getByRole('link', { name: 'Create a match' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Places at your level' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Needs your attention' })).toBeNull();
    cleanup();
    view(noMatch({ matches: { status: 'empty' } }));
    expect(within(nextCard()).getByText('Pick a day and invite the group.')).toBeTruthy();
  });

  it('puts attention above the open places', () => {
    view(
      noMatch({
        actions: home().actions,
        places: { status: 'ok', value: [place(EVENT, 'North Club', 2)] }
      })
    );
    expect(
      region('Needs your attention').compareDocumentPosition(region('Places at your level')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('keeps each failed read in its own section', () => {
    view(noMatch({ places: { status: 'error' } }));
    expect(within(region('Places at your level')).getByRole('alert')).toBeTruthy();
    expect(within(nextCard()).getByRole('heading', { name: 'No match planned yet' })).toBeTruthy();
    cleanup();
    view(noMatch({ matches: { status: 'error' } }));
    expect(within(region('Next match')).getByRole('alert').textContent).toBe(
      '!This section could not be loaded.'
    );
    expect(screen.queryByRole('article')).toBeNull();
    cleanup();
    view(home({ actions: { status: 'error' } }));
    expect(within(region('Needs your attention')).getByRole('alert')).toBeTruthy();
    expect(nextCard()).toBeTruthy();
  });

  const action = (kind: HomeAction['kind'], extra: Partial<HomeAction> = {}): HomeAction => ({
    kind,
    event_id: EVENT,
    venue_name: 'Centre Court',
    starts_at: '2030-06-08T07:00:00.000Z',
    timezone: 'Europe/Madrid',
    count: null,
    review: null,
    deadline_at: null,
    ...extra
  });

  it('renders each attention item as one link with its own wording', () => {
    view(
      home({
        actions: {
          status: 'ok',
          value: {
            partial: false,
            items: [
              action('result_review', {
                count: 1,
                deadline_at: '2030-06-02T08:30:00.000Z',
                review: {
                  submitter_name: 'Pedro',
                  sets: [
                    { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
                    { position: 2, team_a_games: 4, team_b_games: 6, completed: true }
                  ]
                }
              }),
              action('reconfirmation', { event_id: B }),
              action('organizer_requests', { count: 3 }),
              action('reserve_standby'),
              action('group_filling', { event_id: A })
            ]
          }
        }
      })
    );
    const links = within(region('Needs your attention')).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      // Each set score is joined so that it cannot break.
      'Review result 6\u2060–\u20604, 4\u2060–\u20606From Pedro · due Sun 10:30 AM',
      'Reconfirm your placeCentre Court · Sat, Jun 8, 9:00 AM',
      '3 players want a placeSat, Jun 8, 9:00 AM',
      "You're on the reserve listCentre Court · Sat, Jun 8, 9:00 AM",
      'Your group is fillingCentre Court · Sat, Jun 8, 9:00 AM'
    ]);
    expect(links[1]!.getAttribute('href')).toBe(`/matches/${B}`);
    expect(links[0]!.querySelector('svg')).toBeTruthy();
  });

  it('names the zone of a deadline that differs from the community', () => {
    const deadline = {
      timezone: 'UTC',
      count: 1,
      deadline_at: '2030-06-02T08:30:00.000Z',
      review: { submitter_name: null, sets: [] }
    };
    view(
      home({
        actions: {
          status: 'ok',
          value: { partial: false, items: [action('result_review', deadline)] }
        }
      })
    );
    expect(region('Needs your attention').textContent).toContain('Due Sun, 8:30 AM UTC');
  });

  it('keeps the count text for several results and flags an incomplete list', () => {
    view(home({ actions: { status: 'ok', value: { items: [], partial: true } } }));
    expect(screen.getByRole('status').textContent).toContain('may be incomplete');
    cleanup();
    view(home());
    expect(screen.getByText('2 results awaiting review at Centre Court')).toBeTruthy();
  });

  const member = (id: string, role: 'admin' | 'member', pending_count: number | null) => ({
    id,
    name: id === A ? 'Alpha Club' : 'Beta Club',
    relation: 'member' as const,
    role,
    member_count: 24,
    pending_count
  });
  const joinRow = () => screen.queryByRole('link', { name: /want(s)? to join/ });

  it.each([
    ['en' as const, 1, '1 person wants to join', 'Review their requests'],
    ['en' as const, 3, '3 people want to join', 'Review their requests'],
    ['pt-BR' as const, 1, '1 pessoa quer entrar', 'Analisar os pedidos'],
    ['pt-BR' as const, 3, '3 pessoas querem entrar', 'Analisar os pedidos'],
    ['es' as const, 1, '1 persona quiere unirse', 'Revisar sus solicitudes'],
    ['es' as const, 3, '3 personas quieren unirse', 'Revisar sus solicitudes']
  ])(
    'puts the join requests first in attention for an admin in %s (%s)',
    (locale, count, title, meta) => {
      view(home({ my_communities: [member(A, 'admin', count)] }), {}, locale);
      const row = screen.getByRole('link', { name: title, description: meta });
      expect(row.getAttribute('href')).toBe(`/community/${A}/admin/requests`);
      // Above the match actions, in the same list.
      const list = row.closest('ul')!;
      expect(within(list).getAllByRole('link')[0]).toBe(row);
      expect(within(list).getAllByRole('link')).toHaveLength(2);
    }
  );

  it.each<[string, HomeData['my_communities']]>([
    ['a member', [member(A, 'member', null)]],
    ['no request waiting', [member(A, 'admin', 0)]],
    ['an unknown count', [member(A, 'admin', null)]],
    ['a failed read', null],
    ['requests in another community only', [member(A, 'admin', 0), member(B, 'admin', 4)]]
  ])('shows no join requests to %s', (_name, my_communities) => {
    view(noMatch({ my_communities }));
    expect(screen.queryByRole('region', { name: 'Needs your attention' })).toBeNull();
    expect(joinRow()).toBeNull();
  });

  it.each<[string, HomeData['actions']]>([
    ['there is nothing else', { status: 'empty' }],
    ['the match actions are unavailable', { status: 'unavailable' }],
    ['the match actions failed', { status: 'error' }],
    ['the match actions are incomplete', { status: 'ok', value: { items: [], partial: true } }]
  ])('still shows the join requests when %s', (_name, actions) => {
    view(noMatch({ actions, my_communities: [member(A, 'admin', 3)] }));
    const box = region('Needs your attention');
    expect(within(box).getByRole('link', { name: '3 people want to join' })).toBeTruthy();
    expect(within(box).queryByRole('alert') !== null).toBe(actions.status === 'error');
    expect(within(box).queryByRole('status') !== null).toBe(actions.status === 'ok');
  });

  it('never carries the join requests of the community being left', async () => {
    const my_communities = [member(A, 'admin', 3), member(B, 'admin', 5)];
    const next = home({
      my_communities,
      selection: { selectedId: B, requestedUnavailable: false }
    });
    const { rerenderWith } = view(home({ my_communities }));
    await switchTo('Beta Club', new Promise(() => {}));
    // The old row is inside the hidden box while the switcher already names the new community.
    expect(screen.getByText('3 people want to join').closest('[aria-busy="true"]')).not.toBeNull();
    rerenderWith(next);
    expect(screen.queryByText('3 people want to join')).toBeNull();
    expect(screen.getByRole('link', { name: '5 people want to join' }).getAttribute('href')).toBe(
      `/community/${B}/admin/requests`
    );
  });

  it('shows the level with its real change, chart, reliability and community rank', () => {
    view(home(), { level, levelTrend: trend(0.06) });
    const box = region('Your level');
    expect(box.textContent).toContain('3.82');
    expect(within(box).getByText('+0.06 last match')).toBeTruthy();
    expect(box.querySelector('[data-level-chart]')?.children).toHaveLength(3);
    expect(box.querySelector('[data-level-chart]')?.getAttribute('aria-hidden')).toBe('true');
    expect(
      within(box).getByText('Level trend over the last 3 updates: from 3.40 to 3.82.')
    ).toBeTruthy();
    const meter = within(box).getByRole('meter', { name: 'Reliability' });
    expect(meter.getAttribute('aria-valuetext')).toBe('76%');
    expect(
      within(box).getByRole('link', { name: 'Alpha Club ranking: #2 of 10' }).getAttribute('href')
    ).toBe(`/community/${A}/ranking`);
    expect(within(box).getByRole('link', { name: 'My statistics' }).getAttribute('href')).toBe(
      '/players/me'
    );
    expect(box.textContent).not.toMatch(/to 100%|this season/);
  });

  it.each([
    [0, 'No change last match'],
    [0.001, 'No change last match'],
    [-0.12, '-0.12 last match']
  ])('words a level change of %s', (delta, text) => {
    view(home(), { level, levelTrend: trend(delta) });
    expect(within(region('Your level')).getByText(text)).toBeTruthy();
  });

  it('invents no change or chart without history', () => {
    for (const levelTrend of [null, trend(null, [3.82])]) {
      view(home(), { level, levelTrend });
      expect(region('Your level').textContent).not.toContain('last match');
      expect(region('Your level').querySelector('[data-level-chart]')).toBeNull();
      cleanup();
    }
  });

  const ranking = (skill: HomeData['ranking']): Partial<HomeData> => ({ ranking: skill });
  const skillOk = (value: {
    status: 'ranked' | 'unrated' | 'not_member';
    position: number | null;
    rankedMembers: number | null;
  }): HomeData['ranking'] => ({
    status: 'ok',
    value: {
      skill: { status: 'ok', value: { ...value, movement: null } },
      league: { status: 'empty' }
    }
  });
  it('omits the rank denominator when the read does not provide it and never derives it', () => {
    view(home(ranking(skillOk({ status: 'ranked', position: 4, rankedMembers: null }))), { level });
    const card = screen.getByRole('region', { name: 'Your level' });
    expect(within(card).getByRole('link', { name: 'Alpha Club ranking: #4' })).toBeTruthy();
    expect(card.textContent).toContain('#4');
    expect(card.textContent).not.toMatch(/\bof\b/);
    // Two communities exist in the switcher; that count must never appear as a rank total.
    expect(card.textContent).not.toContain('of 2');
  });

  it('omits an inconsistent denominator smaller than the position', () => {
    view(home(ranking(skillOk({ status: 'ranked', position: 4, rankedMembers: 3 }))), { level });
    expect(screen.getByRole('link', { name: 'Alpha Club ranking: #4' })).toBeTruthy();
  });

  it.each([
    ['unrated', skillOk({ status: 'unrated', position: null, rankedMembers: 12 })],
    ['not a member', skillOk({ status: 'not_member', position: null, rankedMembers: 12 })],
    ['ranked without position', skillOk({ status: 'ranked', position: null, rankedMembers: 12 })],
    [
      'without rank history',
      { status: 'ok', value: { skill: { status: 'empty' }, league: { status: 'empty' } } }
    ]
  ] satisfies [string, HomeData['ranking']][])('says "Not ranked" when %s', (_name, ranked) => {
    view(home(ranking(ranked)), { level });
    const box = region('Your level');
    expect(within(box).getByRole('link', { name: 'Alpha Club ranking: Not ranked' })).toBeTruthy();
    expect(box.textContent).not.toContain('#');
  });

  it.each([
    ['unavailable', { status: 'unavailable' }],
    ['failed', { status: 'error' }],
    [
      'skill read failed',
      { status: 'ok', value: { skill: { status: 'error' }, league: { status: 'empty' } } }
    ]
  ] satisfies [string, HomeData['ranking']][])(
    'leaves the rank out when the ranking is %s',
    (_name, ranked) => {
      view(home(ranking(ranked)), { level });
      const box = region('Your level');
      expect(within(box).queryByRole('link', { name: /ranking/ })).toBeNull();
      expect(box.textContent).toContain('3.82');
      expect(within(box).getByRole('meter', { name: 'Reliability' })).toBeTruthy();
    }
  );

  it('hides the community rank, not the level, while a switch is pending', async () => {
    view(home(), { level });
    // No style sheet here: the wrapper's class is what hides it.
    const row = () => screen.getByRole('link', { name: /#2 of 10/ }).parentElement!;
    const shown = row().className;
    await switchTo('Beta Club', new Promise(() => {}));
    expect(row().className).not.toBe(shown);
    expect(screen.getByRole('region', { name: 'Your level' }).textContent).toContain('3.82');
  });

  it('keeps an unknown unread count unknown', () => {
    view(home({ unread: null }));
    expect(screen.getByTestId('badge').textContent).toBe('unknown');
  });

  it('offers discovery when the caller has no community and hides the switcher', () => {
    view(
      home({
        communities: { status: 'empty' },
        selection: { selectedId: null, requestedUnavailable: false },
        matches: { status: 'unavailable' },
        actions: { status: 'unavailable' },
        ranking: { status: 'unavailable' }
      })
    );
    expect(screen.getByRole('link', { name: 'Find a community' }).getAttribute('href')).toBe(
      '/community/find'
    );
    expect(screen.queryByRole('button', { name: /switch community/ })).toBeNull();
  });

  it('shows a generic notice for a revoked selection without any private name', () => {
    view(home({ selection: { selectedId: A, requestedUnavailable: true } }));
    expect(screen.getByRole('status').textContent).toBe(
      'iThat community is not available to you. Showing your default community instead.'
    );
  });

  it('shows an explicit Home error with retry, never empty sections', async () => {
    const { onRetry } = view(null);
    expect(screen.getByRole('alert').textContent).toContain('Home could not be loaded.');
    expect(screen.queryByRole('region', { name: 'Next match' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  const beta = () =>
    home({
      asOf: '2030-06-01T12:00:05.000Z',
      selection: { selectedId: B, requestedUnavailable: false },
      matches: { status: 'empty' },
      places: { status: 'empty' }
    });

  it('keeps the place of the old community sections, without them, until the new data', async () => {
    const { rerenderWith } = view(home());
    let arrive!: (data: HomeData) => void;
    await switchTo(
      'Beta Club',
      new Promise((resolve) => {
        arrive = resolve;
      })
    );
    expect(switcher().textContent).toContain('Beta Club');
    expect(router.navigate).not.toHaveBeenCalled();
    // Still in the layout: the box around it is marked busy and hidden.
    const section = document.getElementById('home-next-match')!;
    expect(section.closest('[aria-busy="true"]')).not.toBeNull();

    await act(async () => arrive(beta()));
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith({
      to: '/dashboard',
      search: { community: B }
    });
    rerenderWith(beta());
    expect(screen.getByRole('heading', { name: 'No match planned yet' })).toBeTruthy();
    expect(switcher().textContent).toContain('Beta Club');
  });

  it.each([
    ['Home could not be read', null, "Couldn't open Beta Club. You're still in Alpha Club."],
    [
      'the communities could not be read',
      home({ communities: { status: 'error' } }),
      "Couldn't open Beta Club."
    ],
    [
      'the player left it',
      home({ selection: { selectedId: A, requestedUnavailable: true } }),
      "You're no longer a member of Beta Club."
    ]
  ])('keeps the community on screen when %s', async (_name, reply, message) => {
    view(home());
    await switchTo('Beta Club', Promise.resolve(reply));
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(document.getElementById('home-next-match')?.closest('[aria-busy="true"]')).toBeNull();
    expect(screen.getByText('Centre Court')).toBeTruthy();
  });

  it.each([
    ['en' as const, 'Next match', 'Open match', 'Morning, Thiago', 'Today, in 13 hours'],
    ['pt-BR' as const, 'Próxima partida', 'Abrir partida', 'Bom dia, Thiago', 'Hoje, em 13 horas'],
    [
      'es' as const,
      'Próximo partido',
      'Abrir partido',
      'Buenos días, Thiago',
      'Hoy, dentro de 13 horas'
    ]
  ])('hydrates the server markup unchanged in %s', async (locale, title, open, greeting, when) => {
    const ui = () => (
      <I18nextProvider i18n={createI18n(locale)}>
        <HomeDashboard
          home={home({
            asOf: '2030-06-01T08:00:00.000Z',
            matches: {
              status: 'ok',
              value: {
                next: { ...NEXT_MATCH, starts_at: '2030-06-01T21:00:00.000Z', timezone: 'UTC' },
                available: []
              }
            }
          })}
          playerId="me"
          displayName="Thiago"
          level={{ display_level: 3.82, reliability_percent: 76 }}
          onRetry={() => {}}
        />
      </I18nextProvider>
    );
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(ui());
    const errors: unknown[] = [];
    const root = await act(async () =>
      hydrateRoot(container, ui(), { onRecoverableError: (error) => errors.push(error) })
    );
    expect(errors).toEqual([]);
    expect(within(container).getByRole('heading', { level: 1, name: greeting })).toBeTruthy();
    expect(within(container).getByRole('region', { name: title })).toBeTruthy();
    expect(within(container).getByRole('link', { name: open })).toBeTruthy();
    expect(within(container).getByText(when)).toBeTruthy();
    act(() => root.unmount());
    container.remove();
  });
});

describe('Home layout contract', () => {
  const styles = readFileSync('src/features/home/home.styles.ts', 'utf8');

  it('leaves the bottom navigation to the protected shell instead of mounting its own bar', () => {
    expect(styles).not.toContain('navigation:');
    expect(styles).not.toContain('navClearance');
    const route = readFileSync('src/routes/_protected.dashboard.tsx', 'utf8');
    expect(route).not.toContain('Navigation');
    expect(route).not.toContain('navClearance');
  });

  it('relocates profile, management, inbox and discovery off Home', () => {
    const route = readFileSync('src/routes/_protected.dashboard.tsx', 'utf8');
    expect(route).not.toContain('<PlayerProfile');
    expect(route).not.toContain('home-profile');
    expect(route).not.toContain('home-community');
    const overview = readFileSync('src/features/community/CommunityOverview.tsx', 'utf8');
    // D5 (U18): the platform-admin entry lives on Me; community-scoped entries stay here.
    expect(overview).not.toContain('PlatformAdmin');
    expect(overview).toContain('<CommunityInbox');
    const profile = readFileSync('src/features/player/PlayerProfile.tsx', 'utf8');
    expect(profile).toContain('<PlatformAdminEntry');
    expect(profile).toContain('<InvitationDiscoverability');
  });

  it('keeps the Home styles token-driven', () => {
    expect(styles).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
