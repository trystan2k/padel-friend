/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeagueDto, LeagueListResult } from '../src/features/leagues/league-contracts';
import { createI18n } from '../src/i18n/config';

const mocks = vi.hoisted(() => ({
  updateLeague: vi.fn<(request: { data: Record<string, unknown> }) => Promise<LeagueDto>>(),
  activateLeague: vi.fn<(request: { data: Record<string, unknown> }) => Promise<LeagueDto>>(),
  closeLeague: vi.fn<(request: { data: Record<string, unknown> }) => Promise<LeagueDto>>(),
  listMore: vi.fn<(request: { data: Record<string, unknown> }) => Promise<LeagueListResult>>(),
  invalidate: vi.fn<() => Promise<void>>(),
  navigate: vi.fn<(options: Record<string, unknown>) => Promise<void>>(),
  listVersions: vi.fn<(request: { data: Record<string, unknown> }) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to, params, search: _search, activeOptions: _options, ...rest }: any) => (
    <a
      href={String(to)
        .replace('$communityId', params?.communityId ?? '')
        .replace('$leagueId', params?.leagueId ?? '')}
      {...rest}
    >
      {children}
    </a>
  ),
  useRouter: () => ({ invalidate: mocks.invalidate, navigate: mocks.navigate }),
  useNavigate: () => mocks.navigate,
  useParams: () => ({ communityId: '11111111-1111-4111-8111-111111111111' })
}));
vi.mock('../src/lib/use-route-refresh', () => ({ useRouteRefresh: () => undefined }));
vi.mock('../src/features/leagues/league.functions', () => ({
  updateLeague: mocks.updateLeague,
  activateLeague: mocks.activateLeague,
  closeLeague: mocks.closeLeague,
  listMoreLeagues: mocks.listMore,
  listLeagueStandingsVersions: mocks.listVersions
}));

import { LeagueDetailPage } from '../src/features/leagues/LeagueDetailPage';
import { LeagueEntries } from '../src/features/leagues/LeagueEntries';
import {
  LeagueListPage,
  LeaguesTabError,
  LeaguesTabPending
} from '../src/features/leagues/LeagueListPage';
import { LeagueRefused } from '../src/features/leagues/LeagueRouteStates';
import type { LeaguesTabData } from '../src/features/leagues/leagues-tab';
import {
  LEAGUE_COMMUNITY_ID,
  makeFormerParticipantDetail,
  makeLeagueDetail,
  makeLeagueDto,
  makeFinalStandings,
  makeLeagueList,
  makeLiveStandings,
  makeManualLeagueDto,
  makeStandingEntry,
  STANDING_USER_A,
  STANDING_USER_B,
  STANDING_USER_C
} from './helpers/league-dto-fixtures';

/** The detail page with an empty, matching standings read unless a test passes its own. */
function Detail({
  standings,
  standingsError = null,
  versions = null,
  audit = null,
  auditFailed = false,
  viewerId = null,
  viewer = null,
  asOf = '2030-10-16T12:00:00.000Z',
  ...props
}: Partial<ComponentProps<typeof LeagueDetailPage>> &
  Pick<ComponentProps<typeof LeagueDetailPage>, 'data'>) {
  const { status } = props.data.league;
  return (
    <LeagueDetailPage
      {...props}
      standings={
        standings === undefined
          ? status === 'closed'
            ? makeFinalStandings([])
            : makeLiveStandings([], { status })
          : standings
      }
      standingsError={standingsError}
      versions={versions}
      audit={audit}
      auditFailed={auditFailed}
      viewerId={viewerId}
      viewer={viewer}
      asOf={asOf}
    />
  );
}
const pageCursor = { created_at: '2030-01-02T03:04:05.123456Z', id: LEAGUE_COMMUNITY_ID };
const wrap = (node: React.ReactNode, locale: 'en' | 'pt-BR' | 'es' = 'en') => (
  <I18nextProvider i18n={createI18n(locale)}>{node}</I18nextProvider>
);

/** The Leagues tab around one page of the list; nothing else read unless a test passes it. */
function List({
  data,
  ...tab
}: { data: LeagueListResult } & Partial<Omit<LeaguesTabData, 'list'>>) {
  return (
    <LeagueListPage
      data={{
        list: data,
        communities: null,
        unread: 0,
        positions: [],
        standings: null,
        viewer: null,
        viewerId: null,
        asOf: '2030-10-16T12:00:00.000Z',
        ...tab
      }}
    />
  );
}

const ACTIVE_ID = 'a1111111-1111-4111-8111-111111111111';
const CLOSED_ID = 'c1111111-1111-4111-8111-111111111111';
const activeLeague = (overrides: Partial<LeagueDto> = {}) =>
  makeLeagueDto({ id: ACTIVE_ID, name: 'Autumn League', status: 'active', ...overrides });
const closedLeague = (overrides: Partial<LeagueDto> = {}) =>
  makeLeagueDto({
    id: CLOSED_ID,
    name: 'Old Cup',
    status: 'closed',
    closed_at: '2030-07-31T20:00:00.000000Z',
    closed_reason: 'fixed_end_reached',
    start_date: '2030-05-01',
    end_date: '2030-07-31',
    ...overrides
  });
/** Carlos leads with 3 wins, the viewer is second with 2. */
const table = (self: Parameters<typeof makeStandingEntry>[0] = {}) =>
  makeLiveStandings(
    [
      makeStandingEntry({
        user_id: STANDING_USER_A,
        display_name: 'Carlos Díaz',
        wins: 3,
        losses: 0
      }),
      makeStandingEntry({ user_id: STANDING_USER_B, position: 2, ...self })
    ],
    { league_id: ACTIVE_ID }
  );
const hero = () =>
  screen.getByRole('heading', { name: 'Autumn League' }).closest('div')!.parentElement!;

describe('League list and entries', () => {
  beforeEach(() => {
    mocks.listMore.mockReset();
  });
  afterEach(cleanup);

  it('shows the place, the sentence and the season of the active League', () => {
    render(
      wrap(
        <List
          data={makeLeagueList([activeLeague()])}
          standings={table()}
          viewerId={STANDING_USER_B}
        />
      )
    );
    const text = hero().textContent;
    expect(text).toContain('Active');
    expect(text).toContain('#2of 2 players1 win behind Carlos');
    expect(text).toContain('Season from Oct 1 to Dec 20. 9 weeks left.');
    expect(screen.getByRole('link', { name: 'Open standings' }).getAttribute('href')).toBe(
      `/community/${LEAGUE_COMMUNITY_ID}/leagues/${ACTIVE_ID}`
    );
    expect(screen.queryByRole('heading', { level: 1, name: 'Leagues' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Leagues' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('main').getAttribute('data-route-chrome')).toBe('navigation');
  });

  it.each([
    ['has not played', { matches: 0, wins: 0, losses: 0 }, 'Play your first league match'],
    ['is not in the table', { user_id: STANDING_USER_C }, '2playersYou have no row in this table.']
  ])('says so when the viewer %s', (_case, self, expected) => {
    render(
      wrap(
        <List
          data={makeLeagueList([activeLeague()])}
          standings={table(self)}
          viewerId={STANDING_USER_B}
        />
      )
    );
    expect(hero().textContent).toContain(expected);
    expect(hero().textContent).not.toContain('#');
  });

  it('keeps name, season and the list when the table could not be read', () => {
    render(
      wrap(
        <List data={makeLeagueList([activeLeague(), closedLeague()])} viewerId={STANDING_USER_B} />
      )
    );
    expect(hero().textContent).toContain('Oct 1');
    expect(hero().textContent).not.toContain('#');
    expect(hero().textContent).not.toContain('player');
    expect(screen.getByRole('link', { name: 'Open standings' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Old Cup' })).toBeTruthy();
  });

  it('shows only the start of an open-ended season, and the year across two years', () => {
    render(wrap(<List data={makeLeagueList([activeLeague({ end_date: null, end_at: null })])} />));
    expect(hero().textContent).toContain('Started Oct 1');
    expect(hero().textContent).not.toContain('left');
    cleanup();
    render(wrap(<List data={makeLeagueList([activeLeague({ end_date: '2031-02-01' })])} />));
    expect(hero().textContent).toContain('from Oct 1, 2030 to Feb 1, 2031');
  });

  it('shows the active League once, however many pages repeat it', async () => {
    const older = closedLeague();
    render(
      wrap(
        <List
          data={makeLeagueList(
            [activeLeague()],
            {},
            { total: 2, truncated: true, next_cursor: pageCursor }
          )}
        />
      )
    );
    mocks.listMore.mockResolvedValueOnce(makeLeagueList([activeLeague(), older], {}, { total: 2 }));
    await userEvent.click(screen.getByRole('button', { name: 'Show more Leagues' }));
    await screen.findByRole('link', { name: 'Old Cup' });
    expect(screen.getAllByRole('heading', { name: 'Autumn League' })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Autumn League' })).toBeNull();
  });

  it('lists Up next and Finished, with why a League waits and where the viewer finished', () => {
    render(
      wrap(
        <List
          data={makeLeagueList([
            makeLeagueDto({
              id: 'b1111111-1111-4111-8111-111111111111',
              name: 'Winter League',
              blocked_reason: 'active_league_exists'
            }),
            makeLeagueDto({
              id: 'b2222222-1111-4111-8111-111111111111',
              name: 'Spring League',
              start_date: '2030-11-01',
              end_date: null,
              end_at: null,
              end_mode: 'manual',
              blocked_reason: 'explicit_activation_required'
            }),
            closedLeague(),
            closedLeague({
              id: 'c2222222-1111-4111-8111-111111111111',
              name: 'Unplayed Cup',
              end_date: null,
              closed_at: '2030-04-30T20:00:00.000000Z',
              start_date: '2030-02-01'
            })
          ])}
          positions={[{ league_id: CLOSED_ID, position: 3 }]}
        />
      )
    );
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    ).toEqual(['Up next', 'Finished']);
    const describedBy = (name: string) =>
      document.getElementById(screen.getByRole('link', { name }).getAttribute('aria-describedby')!)!
        .textContent;
    expect(describedBy('Winter League')).toBe(
      'Oct 1 – Dec 20Waiting: this community already has an active league.'
    );
    expect(describedBy('Spring League')).toBe(
      'Starts Nov 1Ready to start: an owner or admin must activate it.'
    );
    expect(describedBy('Old Cup')).toBe('May 1 – Jul 31 · You finished 3rd');
    expect(describedBy('Unplayed Cup')).toBe('Feb 1 – Apr 30');
  });

  it.each([
    [1, 'en', 'You finished 1st'],
    [2, 'en', 'You finished 2nd'],
    [11, 'en', 'You finished 11th'],
    [3, 'es', 'Quedaste en 3.º puesto'],
    [3, 'pt-BR', 'Você terminou em 3º']
  ] as const)('writes place %i as an ordinal in %s', (position, locale, expected) => {
    render(
      wrap(
        <List
          data={makeLeagueList([closedLeague()])}
          positions={[{ league_id: CLOSED_ID, position }]}
        />,
        locale
      )
    );
    expect(screen.getByRole('main').textContent).toContain(expected);
  });

  it('offers the first League from an empty community, and no button to others', () => {
    render(wrap(<List data={makeLeagueList([])} />));
    expect(screen.getByRole('heading', { name: 'Start the first league' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Create league' })).toHaveLength(1);
    cleanup();
    render(wrap(<List data={makeLeagueList([], { can_create: false })} />));
    expect(screen.getByText('An admin can start the first league.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Create league' })).toBeNull();
    cleanup();
    render(
      wrap(<List data={makeLeagueList([activeLeague(), closedLeague()], { can_create: false })} />)
    );
    expect(screen.queryByRole('link', { name: 'Create league' })).toBeNull();
    expect(screen.getByText(/League creation is turned off for members/)).toBeTruthy();
  });

  it('starts with Finished and keeps the create button without an open League', () => {
    render(wrap(<List data={makeLeagueList([closedLeague()])} />));
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    ).toEqual(['Finished']);
    expect(screen.getByRole('link', { name: 'Create league' }).getAttribute('href')).toBe(
      `/community/${LEAGUE_COMMUNITY_ID}/leagues/create`
    );
  });

  it('keeps the Community head while loading and after a failed read', async () => {
    render(wrap(<LeaguesTabPending />));
    expect(screen.getByRole('link', { name: 'Leagues' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('Loading Leagues…')).toBeTruthy();
    cleanup();
    const reset = vi.fn<() => void>();
    render(wrap(<LeaguesTabError error={new Error('LEAGUE_UNAVAILABLE')} reset={reset} />));
    expect(screen.getByRole('link', { name: 'Leagues' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(reset).toHaveBeenCalled());
    cleanup();
  });

  it('shows a refused reader no Community head and nothing to retry', () => {
    render(wrap(<LeagueRefused code="LEAGUE_FORBIDDEN" />));
    expect(screen.getByRole('heading', { name: 'League not available' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Leagues' })).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('orders Upcoming by start and Closed by most recent close, whatever order the server sends', () => {
    const upcoming = (id: string, name: string, start: string) =>
      makeLeagueDto({ id, name, start_at: start });
    const closed = (id: string, name: string, at: string) =>
      makeLeagueDto({
        id,
        name,
        status: 'closed',
        closed_at: at,
        closed_reason: 'fixed_end_reached'
      });
    render(
      wrap(
        <List
          data={makeLeagueList([
            closed(
              'c1111111-1111-4111-8111-111111111111',
              'Old Cup',
              '2030-02-01T00:00:00.000000Z'
            ),
            upcoming(
              'a2222222-1111-4111-8111-111111111111',
              'Late Cup',
              '2031-06-01T00:00:00.000000Z'
            ),
            closed(
              'c2222222-1111-4111-8111-111111111111',
              'New Cup',
              '2030-05-01T00:00:00.000000Z'
            ),
            upcoming(
              'a1111111-1111-4111-8111-111111111111',
              'Soon Cup',
              '2031-01-01T00:00:00.000000Z'
            )
          ])}
        />
      )
    );
    const names = screen
      .getAllByRole('link')
      .map((link) => link.textContent ?? '')
      .filter((text) => text.includes('Cup'))
      .map((text) => text.slice(0, text.indexOf('Cup') + 3));
    expect(names).toEqual(['Soon Cup', 'Late Cup', 'New Cup', 'Old Cup']);
  });

  it('tells the reader the list is partial, translated, and shows nothing when complete', () => {
    const leagues = [makeLeagueDto()];
    const cut = makeLeagueList(
      leagues,
      {},
      { total: 201, truncated: true, next_cursor: pageCursor }
    );
    render(wrap(<List data={cut} />));
    expect(screen.getByRole('status').textContent).toBe('Showing 1 of 201 Leagues.');
    expect(screen.getByRole('button', { name: 'Show more Leagues' })).toBeTruthy();
    cleanup();
    render(wrap(<List data={makeLeagueList(leagues)} />));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull();
    cleanup();
    render(wrap(<List data={cut} />, 'pt-BR'));
    expect(screen.getByRole('status').textContent).toBe('Mostrando 1 de 201 Ligas.');
    expect(screen.getByRole('button', { name: 'Mostrar mais Ligas' })).toBeTruthy();
    cleanup();
    render(wrap(<List data={cut} />, 'es'));
    expect(screen.getByRole('button', { name: 'Mostrar más Ligas' })).toBeTruthy();
  });

  it('Show more fetches the next page, appends it, and offers retry on failure', async () => {
    const first = makeLeagueDto({ id: 'a1111111-1111-4111-8111-111111111111', name: 'First Cup' });
    const second = makeLeagueDto({
      id: 'b1111111-1111-4111-8111-111111111111',
      name: 'Second Cup'
    });
    render(
      wrap(
        <List
          data={makeLeagueList([first], {}, { total: 2, truncated: true, next_cursor: pageCursor })}
        />
      )
    );
    mocks.listMore.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Show more Leagues' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'More Leagues could not be loaded. Try again.'
    );
    mocks.listMore.mockResolvedValueOnce(
      makeLeagueList([second], {}, { total: 2, truncated: false, next_cursor: null })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show more Leagues' }));
    expect(await screen.findByRole('link', { name: /Second Cup/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /First Cup/ })).toBeTruthy();
    expect(mocks.listMore).toHaveBeenLastCalledWith({
      data: { community_id: LEAGUE_COMMUNITY_ID, cursor: pageCursor }
    });
    expect(screen.queryByRole('button', { name: 'Show more Leagues' })).toBeNull();
    // The live status survives the final page and announces completion.
    expect(screen.getByRole('status').textContent).toBe(
      'All 2 Leagues are shown. Reload to check for newer ones.'
    );
  });

  it('keeps keyboard focus through Show more and moves it to the first new League', async () => {
    const first = makeLeagueDto({ id: 'a1111111-1111-4111-8111-111111111111', name: 'First Cup' });
    const second = makeLeagueDto({
      id: 'b1111111-1111-4111-8111-111111111111',
      name: 'Second Cup'
    });
    render(
      wrap(
        <List
          data={makeLeagueList([first], {}, { total: 2, truncated: true, next_cursor: pageCursor })}
        />
      )
    );
    let finish: (page: LeagueListResult) => void = () => undefined;
    mocks.listMore.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await userEvent.tab();
    await userEvent.tab();
    const button = screen.getByRole('button', { name: 'Show more Leagues' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    // Loading: still focused (not removed from the tab order), announced, and not re-fireable.
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('status').textContent).toBe('Loading more Leagues…');
    await userEvent.keyboard('{Enter}');
    expect(mocks.listMore).toHaveBeenCalledTimes(1);
    finish(makeLeagueList([second], {}, { total: 2, truncated: false, next_cursor: null }));
    const link = await screen.findByRole('link', { name: /Second Cup/ });
    await waitFor(() => expect(document.activeElement).toBe(link));
    expect(screen.getByRole('status').textContent).toBe(
      'All 2 Leagues are shown. Reload to check for newer ones.'
    );
  });

  it('lands focus on the completion status when the final page only repeats shown Leagues', async () => {
    const active = makeLeagueDto({
      id: 'a1111111-1111-4111-8111-111111111111',
      name: 'Old Active',
      status: 'active'
    });
    render(
      wrap(
        <List
          data={makeLeagueList(
            [active],
            {},
            { total: 1, truncated: true, next_cursor: pageCursor }
          )}
        />
      )
    );
    mocks.listMore.mockResolvedValueOnce(
      makeLeagueList([active], {}, { total: 1, truncated: false, next_cursor: null })
    );
    const button = screen.getByRole('button', { name: 'Show more Leagues' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Show more Leagues' })).toBeNull()
    );
    const status = screen.getByRole('status');
    await waitFor(() => expect(document.activeElement).toBe(status));
    expect(status.getAttribute('tabindex')).toBe('-1');
  });

  it('focuses the first new League in rendered order, not server order', async () => {
    const dto = (id: string, name: string, extra: Partial<LeagueDto>) =>
      makeLeagueDto({ id, name, ...extra });
    const shown = dto('a1111111-1111-4111-8111-111111111111', 'Shown Active', { status: 'active' });
    const closed = dto('c1111111-1111-4111-8111-111111111111', 'Fresh Closed', {
      status: 'closed',
      closed_at: '2030-05-01T00:00:00.000000Z',
      closed_reason: 'fixed_end_reached'
    });
    const late = dto('b2222222-1111-4111-8111-111111111111', 'Fresh Late', {
      start_at: '2031-06-01T00:00:00.000000Z'
    });
    const soon = dto('b1111111-1111-4111-8111-111111111111', 'Fresh Soon', {
      start_at: '2031-01-01T00:00:00.000000Z'
    });
    render(
      wrap(
        <List
          data={makeLeagueList([shown], {}, { total: 4, truncated: true, next_cursor: pageCursor })}
        />
      )
    );
    // Server order is newest-created first (closed, late, soon); rendering shows soon first.
    mocks.listMore.mockResolvedValueOnce(
      makeLeagueList([closed, late, soon], {}, { total: 4, truncated: false, next_cursor: null })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show more Leagues' }));
    const link = await screen.findByRole('link', { name: /Fresh Soon/ });
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it('does not claim completeness for Leagues created after the list started', async () => {
    const first = makeLeagueDto({ id: 'a1111111-1111-4111-8111-111111111111', name: 'First Cup' });
    const second = makeLeagueDto({
      id: 'b1111111-1111-4111-8111-111111111111',
      name: 'Second Cup'
    });
    render(
      wrap(
        <List
          data={makeLeagueList([first], {}, { total: 2, truncated: true, next_cursor: pageCursor })}
        />
      )
    );
    // A third League was created meanwhile: the server's current total is 3 but it sorts ahead
    // of the cursor and can never load here, so the claim must stay at the list's own 2.
    mocks.listMore.mockResolvedValueOnce(
      makeLeagueList([second], {}, { total: 3, truncated: false, next_cursor: null })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show more Leagues' }));
    await screen.findByRole('link', { name: /Second Cup/ });
    const text = screen.getByRole('status').textContent ?? '';
    expect(text).toContain('All 2 Leagues are shown');
    expect(text).not.toContain('3');
    expect(text).toContain('Reload');
  });

  it.each([
    ['a new League', true],
    ['only already-shown Leagues', false]
  ] as const)(
    'does not steal focus when the user moved away while the response was pending (%s)',
    async (_label, hasNew) => {
      const shown = makeLeagueDto({
        id: 'a1111111-1111-4111-8111-111111111111',
        name: 'Shown Cup'
      });
      const fresh = makeLeagueDto({
        id: 'b1111111-1111-4111-8111-111111111111',
        name: 'Fresh Cup'
      });
      render(
        wrap(
          <List
            data={makeLeagueList(
              [shown],
              {},
              { total: 2, truncated: true, next_cursor: pageCursor }
            )}
          />
        )
      );
      let finish: (page: LeagueListResult) => void = () => undefined;
      mocks.listMore.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
      const button = screen.getByRole('button', { name: 'Show more Leagues' });
      button.focus();
      await userEvent.keyboard('{Enter}');
      const elsewhere = screen.getByRole('link', { name: 'Create league' });
      elsewhere.focus();
      expect(document.activeElement).toBe(elsewhere);
      finish(
        makeLeagueList(
          hasNew ? [fresh] : [shown],
          {},
          { total: 2, truncated: false, next_cursor: null }
        )
      );
      await waitFor(() =>
        expect(screen.getByRole('status').textContent).toContain(
          hasNew ? 'All 2 Leagues are shown' : 'All 2 Leagues are shown'
        )
      );
      if (hasNew) await screen.findByRole('link', { name: /Fresh Cup/ });
      expect(document.activeElement).toBe(elsewhere);
    }
  );

  it('keeps focus on the button when loading more fails', async () => {
    render(
      wrap(
        <List
          data={makeLeagueList(
            [makeLeagueDto()],
            {},
            { total: 2, truncated: true, next_cursor: pageCursor }
          )}
        />
      )
    );
    mocks.listMore.mockRejectedValueOnce(new Error('offline'));
    const button = screen.getByRole('button', { name: 'Show more Leagues' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('alert');
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('shows a League that moved between pages once, in presentation order', async () => {
    const early = makeLeagueDto({
      id: 'a1111111-1111-4111-8111-111111111111',
      name: 'Early Cup',
      start_at: '2030-01-01T00:00:00.000000Z'
    });
    const late = makeLeagueDto({
      id: 'b1111111-1111-4111-8111-111111111111',
      name: 'Late Cup',
      start_at: '2031-01-01T00:00:00.000000Z'
    });
    render(
      wrap(
        <List
          data={makeLeagueList([late], {}, { total: 2, truncated: true, next_cursor: pageCursor })}
        />
      )
    );
    // The next page repeats `late` (it moved across the boundary) and adds `early`.
    mocks.listMore.mockResolvedValueOnce(
      makeLeagueList([late, early], {}, { total: 2, truncated: false, next_cursor: null })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show more Leagues' }));
    await screen.findByRole('link', { name: /Early Cup/ });
    const names = screen.getAllByRole('link').map((link) => link.textContent ?? '');
    expect(names.filter((text) => text.includes('Late Cup'))).toHaveLength(1);
    expect(names.findIndex((text) => text.includes('Early Cup'))).toBeLessThan(
      names.findIndex((text) => text.includes('Late Cup'))
    );
  });

  it('links every active community from the dashboard entry, for members as well as Admins', () => {
    render(
      wrap(
        <LeagueEntries
          communities={[
            { id: LEAGUE_COMMUNITY_ID, name: 'Pádel & Amigos' },
            { id: '22222222-2222-4222-8222-222222222222', name: 'Club B' }
          ]}
        />
      )
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Leagues' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Leagues in Club B' }).getAttribute('href')).toBe(
      '/community/22222222-2222-4222-8222-222222222222/leagues'
    );
    expect(screen.getByRole('link', { name: 'Club B statistics' }).getAttribute('href')).toBe(
      '/community/22222222-2222-4222-8222-222222222222/statistics'
    );
    cleanup();
    const { container } = render(wrap(<LeagueEntries communities={[]} />));
    expect(container.textContent).toBe('');
  });
});

describe('League detail management', () => {
  beforeEach(() => {
    mocks.updateLeague.mockReset();
    mocks.activateLeague.mockReset();
    mocks.closeLeague.mockReset();
    mocks.invalidate.mockReset().mockResolvedValue();
  });
  afterEach(cleanup);

  const manage = () => screen.getByRole('button', { name: 'Manage' });
  const heading = () => screen.getByRole('heading', { level: 1 });
  /** Opens "Manage" and returns its sheet. */
  const openManage = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(manage());
    return screen.findByRole('dialog', { name: 'Manage league' });
  };
  const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
    user.click(within(await openManage(user)).getByRole('button', { name }));
  const actionsOf = (sheet: HTMLElement) =>
    within(sheet)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-labelledby'))
      .filter((id): id is string => id !== null)
      .map((id) => document.getElementById(id)!.textContent);

  it('hides every control from someone who cannot manage the League', () => {
    render(
      wrap(
        <Detail
          data={makeLeagueDetail({
            can_manage: false,
            blocked_reason: 'explicit_activation_required',
            activation_due: true
          })}
        />
      )
    );
    expect(heading().textContent).toBe('Autumn League');
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    expect(screen.getByText('Ready to start: an owner or admin must activate it.')).toBeTruthy();
    expect(screen.getByText('Starts Oct 1, 2030 · ends Dec 20, 2030')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Not started yet' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('keeps description, community, owner, dates, time zone and award in "About"', async () => {
    render(
      wrap(
        <Detail
          data={makeLeagueDetail({
            description: 'Our autumn season.',
            minimum_matches_for_final_award: 8
          })}
        />
      )
    );
    const about = screen.getByRole('button', { name: 'About this league' });
    expect(about.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(about);
    expect(screen.getByText('Our autumn season.')).toBeTruthy();
    const facts = screen
      .getAllByRole('term')
      .map((term) => `${term.textContent}: ${term.nextElementSibling!.textContent}`);
    expect(facts).toEqual([
      'Community: Pádel & Amigos',
      'Owner: Alex Rivera',
      'Dates: Oct 1 – Dec 20',
      'Time zone: Europe/Madrid',
      'Matches for award: 8'
    ]);
    expect(screen.getByText(/Skill level is never used/)).toBeTruthy();
  });

  it.each([
    ['an Upcoming League that can start', {}, ['Edit league']],
    ['a due Upcoming League', { activation_due: true }, ['Edit league', 'Activate league']],
    ['an Active League with a fixed end date', { status: 'active' as const }, ['Edit league']],
    [
      'an Active League that is ended by hand',
      { status: 'active' as const, end_mode: 'manual' as const, end_date: null, end_at: null },
      ['Edit league', 'End league']
    ]
  ])('offers in "Manage" what %s allows', async (_case, league, expected) => {
    const user = userEvent.setup();
    render(wrap(<Detail data={makeLeagueDetail(league)} />));
    expect(actionsOf(await openManage(user))).toEqual(expected);
  });

  it('returns focus to "Manage" when the sheet is closed', async () => {
    const user = userEvent.setup();
    render(wrap(<Detail data={makeLeagueDetail()} />));
    const sheet = await openManage(user);
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(manage()));
  });

  it('activates a blocked Upcoming League with the expected version', async () => {
    const user = userEvent.setup();
    mocks.activateLeague.mockResolvedValue(makeLeagueDto({ status: 'active', version: 4 }));
    render(
      wrap(
        <Detail
          data={makeLeagueDetail({ version: 3, blocked_reason: 'explicit_activation_required' })}
        />
      )
    );
    await choose(user, 'Activate league');
    expect(mocks.activateLeague).toHaveBeenCalledWith({
      data: { league_id: makeLeagueDto().id, expected_version: 3 }
    });
    expect(await screen.findByText('League activated.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('heading', { name: 'Not started yet' })).toBeNull();
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it('explains an activation refused because another League is Active', async () => {
    const user = userEvent.setup();
    mocks.activateLeague.mockRejectedValue(new Error('LEAGUE_ACTIVE_EXISTS'));
    render(wrap(<Detail data={makeLeagueDetail({ blocked_reason: 'active_league_exists' })} />));
    expect(screen.getByText('Waiting: this community already has an active league.')).toBeTruthy();
    const sheet = await openManage(user);
    const row = within(sheet).getByRole('button', { name: 'Activate league' });
    expect(document.getElementById(row.getAttribute('aria-describedby')!)!.textContent).toMatch(
      /Another league is active/
    );
    await user.click(row);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This community already has one Active League. Close it or wait until it ends.'
    );
  });

  const manual = (overrides: Partial<LeagueDto> = {}) =>
    makeLeagueDetail({ ...makeManualLeagueDto({ status: 'active', version: 2, ...overrides }) });
  const closedManual = () =>
    makeManualLeagueDto({
      status: 'closed',
      version: 3,
      closed_at: '2030-05-01T10:00:00.000000Z',
      closed_reason: 'manual'
    });

  it('ends an open-ended League only after an explicit confirmation', async () => {
    const user = userEvent.setup();
    mocks.closeLeague.mockResolvedValue(closedManual());
    render(wrap(<Detail data={manual()} />));
    await choose(user, 'End league');
    const sheet = await screen.findByRole('alertdialog');
    expect(within(sheet).getByText('End Autumn League now?')).toBeTruthy();
    expect(within(sheet).getByText(/confirmed later still counts/)).toBeTruthy();
    // Frame d6ANDN: "End league" above "Keep it going", while the safe action holds first focus.
    const confirm = within(sheet).getByRole('button', { name: 'End league' });
    const keep = within(sheet).getByRole('button', { name: 'Keep it going' });
    expect(confirm.compareDocumentPosition(keep) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(keep));
    await user.click(keep);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(manage()));
    expect(mocks.closeLeague).not.toHaveBeenCalled();

    await choose(user, 'End league');
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'End league' })
    );
    expect(mocks.closeLeague).toHaveBeenCalledWith({
      data: { league_id: makeLeagueDto().id, expected_version: 2 }
    });
    expect(await screen.findByText('League closed.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByText(/closed manually/)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(heading()));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
  });

  it('cannot be closed while the command runs, and a double tap ends the League once', async () => {
    const user = userEvent.setup();
    let finish: (league: LeagueDto) => void = () => undefined;
    mocks.closeLeague.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    render(wrap(<Detail data={manual()} />));
    await choose(user, 'End league');
    const sheet = await screen.findByRole('alertdialog');
    await user.dblClick(within(sheet).getByRole('button', { name: 'End league' }));
    await user.keyboard('{Escape}');
    expect(
      within(sheet).getByRole('button', { name: 'Keep it going' }).hasAttribute('disabled')
    ).toBe(true);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(mocks.closeLeague).toHaveBeenCalledTimes(1);
    finish(closedManual());
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('keeps a failure in the sheet and reloads when somebody else changed the League', async () => {
    const user = userEvent.setup();
    mocks.closeLeague.mockRejectedValue(new Error('LEAGUE_VERSION_CONFLICT'));
    render(wrap(<Detail data={manual()} />));
    await choose(user, 'End league');
    const sheet = await screen.findByRole('alertdialog');
    await user.click(within(sheet).getByRole('button', { name: 'End league' }));
    expect((await within(sheet).findByRole('alert')).textContent).toContain(
      'This League changed in the meantime'
    );
    expect(mocks.invalidate).toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });

  it('says so on the page when the other manager already ended the League', async () => {
    const user = userEvent.setup();
    mocks.closeLeague.mockRejectedValue(new Error('LEAGUE_VERSION_CONFLICT'));
    const detail = manual();
    const view = render(wrap(<Detail data={detail} />));
    await choose(user, 'End league');
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'End league' })
    );
    await screen.findByRole('alert');
    view.rerender(wrap(<Detail data={{ ...detail, league: closedManual() }} />));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toContainEqual(
      expect.stringContaining('This League changed in the meantime')
    );
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });

  const ending = async (
    entries: ReturnType<typeof makeStandingEntry>[],
    awaiting: number | null = null
  ) => {
    const user = userEvent.setup();
    render(
      wrap(
        <Detail
          data={manual()}
          standings={makeLiveStandings(entries)}
          viewer={{
            league_id: makeLeagueDto().id,
            next_match: null,
            awaiting_results: awaiting,
            own_positions: []
          }}
        />
      )
    );
    await choose(user, 'End league');
    return screen.findByRole('alertdialog');
  };
  const laura = (overrides = {}) =>
    makeStandingEntry({
      user_id: STANDING_USER_A,
      display_name: 'Laura Martín',
      wins: 8,
      ...overrides
    });
  const javier = (overrides = {}) =>
    makeStandingEntry({
      user_id: STANDING_USER_B,
      display_name: 'Javier Soto',
      position: 2,
      wins: 6,
      ...overrides
    });
  const factsOf = (sheet: HTMLElement) =>
    within(sheet)
      .queryAllByRole('listitem')
      .map((item) => item.textContent);

  it.each([
    ['the winner', [laura(), javier()], ['Laura wins the league8 wins, ahead of Javier with 6']],
    [
      'a winner on tiebreaks',
      [laura(), javier({ wins: 8 })],
      ['Laura wins the league8 wins, ahead of Javier on tiebreaks']
    ],
    [
      'the first player above the minimum',
      [laura({ award_eligible: false }), javier()],
      ['Javier wins the league6 wins']
    ],
    [
      'everyone in a shared first place',
      [laura(), javier({ position: 1, wins: 8 })],
      ['Laura and Javier share first place8 wins each']
    ],
    [
      'nobody',
      [laura({ award_eligible: false })],
      ['Nobody has enough matches to win yet.Play 2 matches to qualify for the award.']
    ]
  ])('says before ending that %s would win', async (_case, entries, expected) => {
    expect(factsOf(await ending(entries))).toEqual(expected);
  });

  it.each([
    [1, '1 result waiting for reviewIt still counts if it was played before you end the league.'],
    [
      2,
      '2 results waiting for reviewThey still count if they were played before you end the league.'
    ],
    [0, undefined],
    [null, undefined]
  ])('names %s waiting results', async (awaiting, expected) => {
    expect(factsOf(await ending([laura()], awaiting))[1]).toBe(expected);
  });

  it('never offers to end a League with a fixed end date', async () => {
    const user = userEvent.setup();
    render(wrap(<Detail data={makeLeagueDetail({ status: 'active' })} />));
    const sheet = await openManage(user);
    expect(within(sheet).queryByRole('button', { name: 'End league' })).toBeNull();
  });

  it('sends no lifecycle command while offline and says nothing was sent', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    try {
      render(
        wrap(
          <Detail
            data={makeLeagueDetail({ version: 3, blocked_reason: 'explicit_activation_required' })}
          />
        )
      );
      await choose(user, 'Activate league');
      expect((await screen.findByRole('alert')).textContent).toContain('You are offline');
      expect(mocks.activateLeague).not.toHaveBeenCalled();
      expect(screen.queryByText('League activated.')).toBeNull();
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    }
  });

  it('reports a lost connection as outcome-unknown, reloads and never claims success', async () => {
    const user = userEvent.setup();
    mocks.activateLeague.mockRejectedValue(new TypeError('Failed to fetch'));
    render(
      wrap(
        <Detail
          data={makeLeagueDetail({ version: 3, blocked_reason: 'explicit_activation_required' })}
        />
      )
    );
    await choose(user, 'Activate league');
    expect((await screen.findByRole('alert')).textContent).toContain("couldn't confirm");
    expect(screen.queryByText('League activated.')).toBeNull();
    expect(mocks.activateLeague).toHaveBeenCalledTimes(1);
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it('reloads and explains a version conflict', async () => {
    const user = userEvent.setup();
    mocks.updateLeague.mockRejectedValue(new Error('LEAGUE_VERSION_CONFLICT'));
    render(wrap(<Detail data={makeLeagueDetail()} />));
    await choose(user, 'Edit league');
    const name = screen.getByLabelText('League name');
    await user.clear(name);
    await user.type(name, 'Renamed');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'This League changed in the meantime'
    );
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it('leaves the editor and says why when the League closed underneath it', async () => {
    const user = userEvent.setup();
    mocks.updateLeague.mockRejectedValue(new Error('LEAGUE_VERSION_CONFLICT'));
    const detail = makeLeagueDetail({ status: 'active' });
    const view = render(wrap(<Detail data={detail} />));
    await choose(user, 'Edit league');
    const name = screen.getByLabelText('League name');
    await user.clear(name);
    await user.type(name, 'Renamed');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('alert');
    view.rerender(
      wrap(
        <Detail
          data={makeLeagueDetail({
            status: 'closed',
            version: 2,
            closed_at: '2030-10-16T10:00:00.000000Z',
            closed_reason: 'manual'
          })}
        />
      )
    );
    expect(screen.queryByLabelText('League name')).toBeNull();
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toContain(
      "This league has ended, so your changes weren't saved."
    );
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });

  it('edits only what changed and keeps the period untouched on a rename', async () => {
    const user = userEvent.setup();
    mocks.updateLeague.mockResolvedValue(makeLeagueDto({ name: 'Renamed', version: 2 }));
    render(wrap(<Detail data={makeLeagueDetail()} />));
    await choose(user, 'Edit league');
    const name = screen.getByLabelText('League name');
    await user.clear(name);
    await user.type(name, 'Renamed');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(mocks.updateLeague).toHaveBeenCalledWith({
      data: { league_id: makeLeagueDto().id, expected_version: 1, changes: { name: 'Renamed' } }
    });
    expect(await screen.findByText('Changes saved.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Renamed' })).toBeTruthy();
    expect(screen.queryByLabelText('League name')).toBeNull();
  });

  it('sends the whole period change when switching to an open-ended League', async () => {
    const user = userEvent.setup();
    mocks.updateLeague.mockResolvedValue(makeManualLeagueDto({ version: 2 }));
    render(wrap(<Detail data={makeLeagueDetail()} />));
    await choose(user, 'Edit league');
    await user.click(screen.getByRole('radio', { name: 'When I end it' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(mocks.updateLeague).toHaveBeenCalledWith({
      data: {
        league_id: makeLeagueDto().id,
        expected_version: 1,
        changes: { end_mode: 'manual', end_date: null }
      }
    });
  });

  it('locks the period fields once events use the League but keeps naming editable', async () => {
    const user = userEvent.setup();
    render(wrap(<Detail data={makeLeagueDetail({ period_locked: true })} />));
    await choose(user, 'Edit league');
    expect(screen.getByLabelText('Starts').hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText('Ends').hasAttribute('disabled')).toBe(true);
    expect(
      screen.getByRole('radio', { name: 'On a date' }).hasAttribute('disabled') ||
        screen.getByRole('radio', { name: 'On a date' }).getAttribute('aria-disabled') === 'true'
    ).toBe(true);
    expect(screen.getByLabelText('League name').hasAttribute('disabled')).toBe(false);
    const group = screen.getByRole('radiogroup', { name: 'How it ends' });
    const described = group
      .getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual([
      'Locked',
      'Dates can no longer change because this league is closed or already used by matches.'
    ]);
  });

  it('locks only the start date of an Active League and says why', async () => {
    const user = userEvent.setup();
    render(
      wrap(
        <Detail
          data={makeLeagueDetail({
            status: 'active',
            start_date: '2020-01-01',
            end_date: '2030-12-20'
          })}
        />
      )
    );
    await choose(user, 'Edit league');
    expect(screen.getByLabelText('Starts').hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText('Ends').hasAttribute('disabled')).toBe(false);
    expect(
      screen.getByText("The start date can't change after the league has started.")
    ).toBeTruthy();
  });

  it('replaces the page while editing and returns focus to "Manage"', async () => {
    const user = userEvent.setup();
    render(wrap(<Detail data={makeLeagueDetail()} />));
    await choose(user, 'Edit league');
    const title = screen.getByRole('heading', { level: 1, name: 'Edit league' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(manage());
    await choose(user, 'Edit league');
    await user.click(screen.getByRole('button', { name: 'Back to the league' }));
    expect(heading().textContent).toBe('Autumn League');
    expect(mocks.updateLeague).not.toHaveBeenCalled();
  });

  it('shows who closed it and why for a closed League, translated', () => {
    render(
      wrap(
        <Detail
          data={makeLeagueDetail({
            status: 'closed',
            closed_at: '2030-12-20T22:59:59.999999Z',
            closed_reason: 'fixed_end_reached',
            can_manage: true
          })}
        />,
        'es'
      )
    );
    expect(screen.getByText('Terminó', { selector: 'dt' })).toBeTruthy();
    expect(screen.getByText(/fecha de fin alcanzada/)).toBeTruthy();
    // No management action on a closed League: the history retry and the facts remain.
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Reintentar',
      'Sobre esta liga'
    ]);
  });
});

describe('League detail for a former participant', () => {
  afterEach(cleanup);

  it('shows the read-only notice and returns to the match history', () => {
    render(wrap(<Detail data={makeFormerParticipantDetail({ status: 'active' })} />));
    expect(screen.getByTestId('former-participant-notice').textContent).toContain(
      'You’re no longer a member of Pádel & Amigos. You can still see the leagues you played in.'
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Autumn League');
    const back = screen.getByRole('link', { name: 'Back to match history' });
    expect(back.getAttribute('href')).toBe('/matches/past');
    expect(screen.queryByRole('link', { name: 'Back to Leagues' })).toBeNull();
  });

  it('offers no community links, management actions or audit, even for a closed League', () => {
    render(
      wrap(
        <Detail
          data={makeFormerParticipantDetail({
            status: 'closed',
            closed_at: '2030-12-20T22:59:59.999999Z',
            closed_reason: 'manual'
          })}
        />
      )
    );
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/matches/past']);
    for (const name of [/Manage/, /Activate league/, /End league/, /Edit league/])
      expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('keeps the member experience unchanged for an ordinary non-manager member', () => {
    render(wrap(<Detail data={makeLeagueDetail({ status: 'active', can_manage: false })} />));
    expect(screen.queryByTestId('former-participant-notice')).toBeNull();
    const back = screen.getByRole('link', { name: 'Back to Leagues' });
    expect(back.getAttribute('href')).toBe(`/community/${LEAGUE_COMMUNITY_ID}/leagues`);
    expect(screen.getByRole('link', { name: 'League statistics' })).toBeTruthy();
  });

  it('shows live standings in the read-only view', () => {
    render(
      wrap(
        <Detail
          data={makeFormerParticipantDetail({ status: 'active' })}
          standings={makeLiveStandings([makeStandingEntry()], { status: 'active' })}
        />
      )
    );
    expect(screen.getAllByText('Ana').length).toBeGreaterThan(0);
  });

  it.each([
    ['pt-BR', 'Você não é mais membro de Pádel & Amigos.', 'Voltar ao histórico de partidas'],
    ['es', 'Ya no eres miembro de Pádel & Amigos.', 'Volver al historial de partidos']
  ] as const)('translates the notice and back link in %s', (locale, notice, back) => {
    render(wrap(<Detail data={makeFormerParticipantDetail({ status: 'active' })} />, locale));
    expect(screen.getByTestId('former-participant-notice').textContent).toContain(notice);
    expect(screen.getByRole('link', { name: back }).getAttribute('href')).toBe('/matches/past');
  });
});
