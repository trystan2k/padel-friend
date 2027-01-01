/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';

const mocks = vi.hoisted(() => ({
  invalidate: vi.fn<() => Promise<void>>(),
  navigate:
    vi.fn<
      (options: {
        search: (previous: Record<string, unknown>) => Record<string, unknown>;
      }) => Promise<void>
    >(),
  closeLeague: vi.fn<(request: { data: Record<string, unknown> }) => Promise<unknown>>(),
  listVersions: vi.fn<(request: { data: Record<string, unknown> }) => Promise<unknown>>(),
  getAudit: vi.fn<(request: { data: Record<string, unknown> }) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to, params, ...rest }: any) => (
    <a
      href={String(to)
        .replace('$communityId', params?.communityId ?? '')
        .replace('$leagueId', params?.leagueId ?? '')}
      {...rest}
    >
      {children}
    </a>
  ),
  useRouter: () => ({ invalidate: mocks.invalidate, navigate: mocks.navigate })
}));
vi.mock('../src/features/leagues/league.functions', () => ({
  updateLeague: vi.fn<() => void>(),
  activateLeague: vi.fn<() => void>(),
  closeLeague: mocks.closeLeague,
  listLeagueStandingsVersions: mocks.listVersions,
  getLeagueStandingsAudit: mocks.getAudit
}));

import { LeagueDetailPage } from '../src/features/leagues/LeagueDetailPage';
import { LeagueStandingsHistory } from '../src/features/leagues/LeagueStandingsHistory';
import { useRefreshWhenVisible } from '../src/features/leagues/league-standings-refresh';
import {
  makeFinalStandings,
  makeLeagueDetail,
  makeLeagueDto,
  makeLiveStandings,
  makeManualLeagueDto,
  makeStandingEntry,
  makeVersionSummary,
  STANDING_USER_A,
  STANDING_USER_B,
  STANDING_USER_C
} from './helpers/league-dto-fixtures';

type Locale = 'en' | 'pt-BR' | 'es';
const wrap = (node: React.ReactNode, locale: Locale = 'en') => (
  <I18nextProvider i18n={createI18n(locale)}>{node}</I18nextProvider>
);
function Detail({
  standings = null,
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
  return (
    <LeagueDetailPage
      {...props}
      standings={standings}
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

const active = (overrides = {}) => makeLeagueDetail({ status: 'active', version: 3, ...overrides });
const closed = (overrides = {}) =>
  makeLeagueDetail({
    status: 'closed',
    closed_at: '2030-12-20T22:59:59.999999Z',
    closed_reason: 'fixed_end_reached',
    version: 4,
    ...overrides
  });

const ana = makeStandingEntry();
const bia = makeStandingEntry({
  user_id: STANDING_USER_B,
  display_name: 'Bia',
  position: 2,
  wins: 1,
  losses: 2,
  sets_won: 3,
  sets_lost: 5,
  set_differential: -2,
  award_eligible: true
});
const tiedLow = (id: string, name: string) =>
  makeStandingEntry({
    user_id: id,
    display_name: name,
    position: 3,
    matches: 1,
    wins: 0,
    losses: 1,
    sets_won: 0,
    sets_lost: 2,
    set_differential: -2,
    award_eligible: false,
    matches_remaining: 1
  });

beforeEach(() => {
  mocks.invalidate.mockReset().mockResolvedValue();
  mocks.navigate.mockReset().mockResolvedValue();
  mocks.closeLeague.mockReset();
  mocks.listVersions.mockReset();
  mocks.getAudit.mockReset();
});
afterEach(cleanup);

/** The compact table of an Active League, one row of cell texts each. */
const compactRows = () =>
  within(screen.getByRole('table', { name: 'Standings' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent));
const title = () => {
  const headings = screen.getAllByRole('heading', { level: 1 });
  expect(headings).toHaveLength(1);
  return headings[0]!.textContent;
};

const nextMatch = (team = 'team_b' as const) => ({
  event_id: 'e1111111-1111-4111-8111-111111111111',
  starts_at: '2030-10-16T17:00:00.000000Z',
  timezone: 'Europe/Madrid',
  venue_name: 'Padel Indoor Madrid',
  own_team: 'team_a' as const,
  players: [
    { player_id: STANDING_USER_C, display_name: 'Caro', team: 'team_a' as const },
    { player_id: STANDING_USER_A, display_name: 'Ana', team },
    { player_id: 'x', display_name: 'Xavi', team }
  ]
});
const context = (next_match: ReturnType<typeof nextMatch> | null) => ({
  league_id: makeLeagueDto().id,
  next_match,
  awaiting_results: null,
  own_positions: []
});

describe('live standings', () => {
  it('shows exact counters, shared places, the viewer and who still has to qualify', () => {
    const standings = makeLiveStandings([ana, bia, tiedLow(STANDING_USER_C, 'Caro')]);
    render(wrap(<Detail data={active()} standings={standings} viewerId={STANDING_USER_B} />));

    const primary = screen.getByRole('table', { name: 'Standings' });
    expect(
      within(primary)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent)
    ).toEqual(['#Place', 'Player', 'PMatches', 'W–L–DWins, losses, draws', 'SetsSet difference']);
    expect(compactRows()).toEqual([
      ['1', 'Ana', '3', '2–1–02 wins, 1 loss, 0 draws', '+2'],
      ['2', 'Bia (you)', '3', '1–2–01 win, 2 losses, 0 draws', '-2'],
      ['3', 'Caro1 to qualify', '1', '0–1–00 wins, 1 loss, 0 draws', '-2']
    ]);
    expect(within(primary).getAllByRole('row')[2]!.getAttribute('aria-current')).toBe('true');
    expect(
      screen.getByText(
        'Most wins leads, then fewer losses, then set difference. Play 2 matches to qualify for the award.'
      )
    ).toBeTruthy();
  });

  it('opens every statistic in a focusable region with "All stats"', async () => {
    const standings = makeLiveStandings([
      ana,
      { ...bia, is_provisional: true },
      tiedLow(STANDING_USER_C, 'Caro')
    ]);
    render(wrap(<Detail data={active()} standings={standings} viewerId={STANDING_USER_B} />));
    const toggle = screen.getByRole('button', { name: 'All stats' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(toggle);
    const region = screen.getByRole('region', { name: /Standings table/ });
    expect(region.getAttribute('tabindex')).toBe('0');
    const table = within(region).getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent)
    ).toEqual([
      'Place',
      'Player',
      'Matches',
      'Wins',
      'Draws',
      'Losses',
      'Sets won',
      'Sets lost',
      'Set difference',
      'Final award'
    ]);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual([
      'Ana',
      'BiaProvisionalYou',
      'Caro'
    ]);
    expect(
      within(rows[0]!)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    ).toEqual(['1', '3', '2', '0', '1', '5', '3', '+2', 'Eligible']);
    expect(within(rows[2]!).getByText('1 more match')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Fewer stats' }));
    expect(screen.queryByRole('region', { name: /Standings table/ })).toBeNull();
  });

  it('marks tied rows with a shared-place label for assistive tech', () => {
    const a = tiedLow(STANDING_USER_A, 'Ana');
    const b = tiedLow(STANDING_USER_B, 'Bia');
    render(wrap(<Detail data={active()} standings={makeLiveStandings([a, b])} />));
    expect(screen.getAllByText('Shared place 3')).toHaveLength(2);
  });

  const field = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      makeStandingEntry({
        user_id: `player-${index + 1}`,
        display_name: `Player ${index + 1}`,
        position: index + 1
      })
    );

  it.each([1, 2, 6])('shows all of %i players without a button', (count) => {
    render(wrap(<Detail data={active()} standings={makeLiveStandings(field(count))} />));
    expect(compactRows()).toHaveLength(count);
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  const renderFor = (count: number, viewer: number) =>
    render(
      wrap(
        <Detail
          data={active()}
          standings={makeLiveStandings(field(count))}
          viewerId={`player-${viewer}`}
        />
      )
    );

  it('shows the own row after the first six when it is the seventh', () => {
    renderFor(7, 7);
    expect(compactRows()).toHaveLength(7);
    expect(compactRows().at(-1)![1]).toContain('Player 7 (you)');
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it('shows six of 60 players and place 40, and the rest on request', async () => {
    renderFor(60, 40);
    expect(compactRows()).toHaveLength(7);
    expect(compactRows().at(-1)![1]).toContain('Player 40 (you)');
    await userEvent.click(screen.getByRole('button', { name: 'Show all 60 players' }));
    expect(compactRows()).toHaveLength(60);
  });

  const carlos = (overrides = {}) =>
    makeStandingEntry({ display_name: 'Ana', wins: 3, losses: 0, ...overrides });
  const self = (overrides = {}) =>
    makeStandingEntry({ user_id: STANDING_USER_C, display_name: 'Caro', ...overrides });

  it.each([
    [
      'leads by wins',
      [self({ wins: 3 }), carlos({ position: 2, wins: 2 })],
      null,
      'You lead by 1 win'
    ],
    [
      'leads on tiebreaks',
      [self({ wins: 3 }), carlos({ position: 2 })],
      null,
      'You lead on tiebreaks'
    ],
    ['shares the lead', [self(), carlos()], null, 'You share first place'],
    ['is behind', [carlos(), self({ position: 2, wins: 1 })], null, '2 wins behind Ana'],
    [
      'is level on wins',
      [carlos(), self({ position: 2, wins: 3 })],
      null,
      'Level on wins with Ana'
    ],
    [
      'can pass the player ahead with the next match',
      [carlos({ losses: 0 }), self({ position: 2, wins: 3, losses: 0, sets_won: 4 })],
      context(nextMatch()),
      'Beat Ana and you lead'
    ],
    [
      'has no match yet',
      [carlos(), self({ position: 2, matches: 0, wins: 0, losses: 0 })],
      null,
      'Play your first league match'
    ],
    ['is not in the table', [carlos()], null, 'Autumn League']
  ])('says how the viewer stands when the viewer %s', (_case, entries, viewer, expected) => {
    render(
      wrap(
        <Detail
          data={active()}
          standings={makeLiveStandings(entries)}
          viewer={viewer}
          viewerId={STANDING_USER_C}
        />
      )
    );
    expect(title()).toBe(expected);
  });

  it('names the next match, links to it and says how things stand today', () => {
    render(
      wrap(
        <Detail
          data={active()}
          standings={makeLiveStandings([
            carlos(),
            self({ position: 2, wins: 3, losses: 0, sets_won: 4 })
          ])}
          viewer={context(nextMatch())}
          viewerId={STANDING_USER_C}
        />
      )
    );
    expect(screen.getByText('Today at 7:00 PM.')).toBeTruthy();
    const row = screen.getByRole('link', { name: 'Next league match' });
    expect(row.getAttribute('href')).toContain('/matches/');
    expect(row.textContent).toContain('Today, 7:00 PM · Padel Indoor Madrid');
    expect(screen.getByRole('main').textContent).toContain('#2of 2 playersLevel on wins with Ana');
  });

  it('shows no match row without a next match, and the season with the place', () => {
    render(
      wrap(
        <Detail
          data={active()}
          standings={makeLiveStandings([ana, bia])}
          viewerId={STANDING_USER_B}
        />
      )
    );
    expect(screen.queryByRole('link', { name: 'Next league match' })).toBeNull();
    expect(screen.getByRole('main').textContent).toContain('#2of 2 players');
    expect(screen.getByText('Season from Oct 1 to Dec 20. 9 weeks left.')).toBeTruthy();
    expect(screen.getByText('2 players, started Tue, Oct 1')).toBeTruthy();
  });

  it('counts the weeks of a season without an end date', () => {
    render(
      wrap(
        <Detail
          data={active({ end_mode: 'manual', end_at: null, end_date: null })}
          standings={makeLiveStandings([ana])}
          viewerId={STANDING_USER_C}
          asOf="2030-11-28T12:00:00.000Z"
        />
      )
    );
    expect(screen.getByRole('main').textContent).toContain('8weeks so farNo end date');
    expect(
      screen.getByText('1 player, started Tue, Oct 1. You have no row in this table.')
    ).toBeTruthy();
  });

  it('tells a viewer without a row so', () => {
    render(
      wrap(
        <Detail data={active()} standings={makeLiveStandings([ana])} viewerId={STANDING_USER_C} />
      )
    );
    expect(screen.getByRole('main').textContent).toContain('1playerYou have no row in this table.');
    expect(screen.getByText('Started Tue, Oct 1')).toBeTruthy();
  });

  it.each([
    ['nobody has played', [makeStandingEntry({ matches: 0, wins: 0, losses: 0 })]],
    ['nobody is listed', []]
  ])('shows no table while %s, with a way to a match', (_case, entries) => {
    render(
      wrap(<Detail data={active()} standings={makeLiveStandings(entries)} viewerId={ana.user_id} />)
    );
    expect(title()).toBe('Everyone starts at zero');
    expect(screen.getByRole('heading', { name: 'No results yet' })).toBeTruthy();
    expect(screen.getByRole('main').textContent).toContain(
      '0league matches playedPlay 2 to qualify for the award'
    );
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('link', { name: 'Create match' }).getAttribute('href')).toBe(
      '/matches/create'
    );
    expect(screen.getByRole('link', { name: 'Find a match' }).getAttribute('href')).toBe(
      '/matches'
    );
  });

  it('offers a retry for an unavailable reader, under one heading', async () => {
    render(wrap(<Detail data={active()} standingsError="LEAGUE_UNAVAILABLE" />));
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    expect(mocks.invalidate).toHaveBeenCalledWith({ sync: true });
    expect(title()).toBe('Autumn League');
  });

  it('translates the Active League in every locale', () => {
    const standings = makeLiveStandings([ana, bia]);
    for (const [locale, heading] of [
      ['pt-BR', 'Classificação'],
      ['es', 'Clasificación']
    ] as const) {
      const view = render(
        wrap(<Detail data={active()} standings={standings} viewerId={ana.user_id} />, locale)
      );
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
      expect(screen.getByRole('main').textContent).not.toMatch(/leagues\.|\{\{/);
      view.unmount();
    }
  });

  it('reads once when the page is returned to, without overlapping calls', async () => {
    let release: () => void = () => undefined;
    mocks.invalidate.mockReset().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    render(wrap(<Detail data={active()} standings={makeLiveStandings([ana])} />));
    const comeBack = () => {
      window.dispatchEvent(new Event('blur'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    };
    comeBack();
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    expect(mocks.invalidate).toHaveBeenCalledWith({ sync: true });
    release();
    await waitFor(() => {
      comeBack();
      expect(mocks.invalidate.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    cleanup();
    mocks.invalidate.mockClear();
    render(wrap(<Detail data={closed()} standings={makeFinalStandings([ana])} />));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
});

describe('league page refresh scheduling', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'Date'] }));
  afterEach(() => vi.useRealTimers());

  const comeBack = () => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  };

  it('reloads an open Fixed League at its cutoff without touching the selected version', async () => {
    // The fixture cutoff is 22:59:59.999999: 3.5 s away.
    vi.setSystemTime(new Date('2030-12-20T22:59:56.500Z'));
    render(wrap(<Detail data={active()} standings={makeLiveStandings([ana])} />));
    await vi.advanceTimersByTimeAsync(3_498);
    expect(mocks.invalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    // A reload only revalidates the loader: the `version` search param is never rewritten.
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('reads again on return after a reload that never settles', async () => {
    mocks.invalidate.mockReset().mockImplementation(() => new Promise<void>(() => undefined));
    render(wrap(<Detail data={active()} standings={makeLiveStandings([ana])} />));
    comeBack();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    comeBack();
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.invalidate).toHaveBeenCalledTimes(2);
  });

  it('never re-reads a closed League', async () => {
    render(wrap(<Detail data={closed()} standings={makeFinalStandings([ana])} />));
    comeBack();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
});

describe('spoken record', () => {
  const spoken = (locale: Locale, count: number) => {
    const { t } = createI18n(locale);
    const args = { count, formattedCount: String(count) };
    return [
      t('leagues.standings.winsSpoken', args),
      t('leagues.standings.lossesSpoken', args),
      t('leagues.standings.drawsSpoken', args)
    ];
  };
  it.each([
    ['en', ['1 win', '1 loss', '1 draw'], ['2 wins', '2 losses', '2 draws']],
    ['es', ['1 victoria', '1 derrota', '1 empate'], ['2 victorias', '2 derrotas', '2 empates']],
    ['pt-BR', ['1 vitória', '1 derrota', '1 empate'], ['2 vitórias', '2 derrotas', '2 empates']]
  ] as const)('pluralizes by count in %s', (locale, one, other) => {
    expect(spoken(locale, 1)).toEqual(one);
    expect(spoken(locale, 2)).toEqual(other);
  });
  // CLDR pt classifies 0 as "one"; an explicit _zero form keeps it plural.
  it.each([
    ['en', ['0 wins', '0 losses', '0 draws']],
    ['es', ['0 victorias', '0 derrotas', '0 empates']],
    ['pt-BR', ['0 vitórias', '0 derrotas', '0 empates']]
  ] as const)('uses plural nouns for zero in %s', (locale, zero) => {
    expect(spoken(locale, 0)).toEqual(zero);
  });
  it.each([
    ['en', '0 wins, 0 losses, 0 draws'],
    ['es', '0 victorias, 0 derrotas, 0 empates'],
    ['pt-BR', '0 vitórias, 0 derrotas, 0 empates']
  ] as const)('speaks a winless record through the rendered table in %s', (locale, text) => {
    const empty = makeStandingEntry({ wins: 0, losses: 0, draws: 0 });
    render(wrap(<Detail data={active()} standings={makeLiveStandings([empty])} />, locale));
    expect(screen.getByText(text)).toBeTruthy();
  });
});

describe('refresh hook', () => {
  function Probe({
    enabled,
    refresh,
    cutoffAt = null
  }: {
    enabled: boolean;
    refresh: () => Promise<unknown>;
    cutoffAt?: string | null;
  }) {
    useRefreshWhenVisible(refresh, enabled, cutoffAt);
    return null;
  }
  describe('timers', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('reads nothing while the page stays visible', async () => {
      const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
      render(<Probe enabled refresh={refresh} />);
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(refresh).not.toHaveBeenCalled();
    });

    it('reloads once at the Fixed cutoff, with no follow-up', async () => {
      vi.setSystemTime(new Date('2030-12-20T22:59:18.000Z'));
      const refresh = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('offline'));
      render(<Probe enabled refresh={refresh} cutoffAt="2030-12-20T22:59:20.000Z" />);
      await vi.advanceTimersByTimeAsync(1_999);
      expect(refresh).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('reaches a cutoff beyond the browser timer range', async () => {
      vi.setSystemTime(new Date('2030-11-01T00:00:00.000Z'));
      const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
      const cutoffAt = '2030-12-20T00:00:00.000Z';
      render(<Probe enabled refresh={refresh} cutoffAt={cutoffAt} />);
      await vi.advanceTimersByTimeAsync(2_147_483_647);
      expect(refresh).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(Date.parse(cutoffAt) - Date.now());
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('does not schedule a cutoff reload that already passed, nor when disabled', async () => {
      vi.setSystemTime(new Date('2030-12-21T00:00:00.000Z'));
      const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
      const view = render(<Probe enabled refresh={refresh} cutoffAt="2030-12-20T22:59:20.000Z" />);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(refresh).not.toHaveBeenCalled();
      view.rerender(
        <Probe enabled={false} refresh={refresh} cutoffAt="2030-12-21T00:00:10.000Z" />
      );
      await vi.advanceTimersByTimeAsync(60_000);
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  it('stops listening once disabled or unmounted', () => {
    const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
    const view = render(<Probe enabled refresh={refresh} />);
    view.rerender(<Probe enabled={false} refresh={refresh} />);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).not.toHaveBeenCalled();
    view.rerender(<Probe enabled refresh={refresh} />);
    view.unmount();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('closing and final standings', () => {
  const confirmClose = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Manage' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'End league' })
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/Matches played after this moment don't count/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'End league' }));
  };

  it('never labels the stale live table final after a close: it waits for the final', async () => {
    const detail = active({ end_mode: 'manual', end_at: null, end_date: null });
    mocks.closeLeague.mockResolvedValue(
      makeManualLeagueDto({
        status: 'closed',
        version: 4,
        closed_at: '2030-11-01T10:00:00.000000Z',
        closed_reason: 'manual'
      })
    );
    // The reload is still running: the stale table must not show, nor claim to be final.
    mocks.invalidate.mockReset().mockImplementation(() => new Promise<void>(() => undefined));
    render(wrap(<Detail data={detail} standings={makeLiveStandings([ana])} />));
    await confirmClose();
    await waitFor(() => expect(screen.getByText('League closed.')).toBeTruthy());
    expect(screen.getByText('Updating standings…')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Final')).toBeNull();
    expect(mocks.invalidate).toHaveBeenCalledWith({ sync: true });
  });

  it('offers a retry when the post-close reload settles without final standings, then recovers', async () => {
    const detail = active({ end_mode: 'manual', end_at: null, end_date: null });
    const closedDto = makeManualLeagueDto({
      status: 'closed',
      version: 4,
      closed_at: '2030-11-01T10:00:00.000000Z',
      closed_reason: 'manual'
    });
    mocks.closeLeague.mockResolvedValue(closedDto);
    const stale = makeLiveStandings([ana]);
    const view = render(wrap(<Detail data={detail} standings={stale} />));
    await confirmClose();
    // The reload finished (or failed) but the standings still describe the old state.
    expect((await screen.findByRole('alert')).textContent).toContain('Something went wrong');
    expect(screen.queryByText('Updating standings…')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();

    mocks.invalidate.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    view.rerender(
      wrap(<Detail data={{ ...detail, league: closedDto }} standings={makeFinalStandings([ana])} />)
    );
    expect((await screen.findAllByRole('table')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
  });

  it('offers a retry when the post-close reload itself fails', async () => {
    const detail = active({ end_mode: 'manual', end_at: null, end_date: null });
    mocks.closeLeague.mockResolvedValue(
      makeManualLeagueDto({ status: 'closed', version: 4, closed_reason: 'manual' })
    );
    mocks.invalidate.mockReset().mockRejectedValue(new Error('offline'));
    render(wrap(<Detail data={detail} standings={makeLiveStandings([ana])} />));
    await confirmClose();
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('offers no close action for a Fixed League and denies it to non-managers', async () => {
    render(wrap(<Detail data={active()} standings={makeLiveStandings([ana])} />));
    await userEvent.click(screen.getByRole('button', { name: 'Manage' }));
    expect(
      within(await screen.findByRole('dialog')).queryByRole('button', { name: 'End league' })
    ).toBeNull();
    cleanup();
    render(
      wrap(
        <Detail
          data={makeLeagueDetail({
            ...makeManualLeagueDto({ status: 'active', can_manage: false })
          })}
          standings={makeLiveStandings([ana])}
        />
      )
    );
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
  });

  it('shows the final table, closed-empty and mismatched states distinctly', () => {
    render(
      wrap(<Detail data={closed()} standings={makeFinalStandings([ana])} viewerId={ana.user_id} />)
    );
    expect(screen.getByText('Final')).toBeTruthy();
    expect(screen.getByText('You reached the minimum for the final award.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Previous Leagues' })).toBeTruthy();
    cleanup();

    render(wrap(<Detail data={closed()} standings={makeFinalStandings([])} />));
    expect(screen.getByText('No results in this League')).toBeTruthy();
    cleanup();

    // The League says closed but the standings are still live: never show it as final.
    render(wrap(<Detail data={closed()} standings={makeLiveStandings([ana])} />));
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('turns an unknown version into a safe translated error with a way back to latest', async () => {
    render(wrap(<Detail data={closed()} standingsError="LEAGUE_STANDINGS_VERSION_NOT_FOUND" />));
    expect(screen.getByRole('alert').textContent).toBe("That standings version doesn't exist.");
    await userEvent.click(screen.getByRole('button', { name: 'View latest version' }));
    const search = mocks.navigate.mock.calls[0]?.[0].search;
    expect(search?.({ version: 9 })).toEqual({ version: undefined });
  });
});

describe('final version history', () => {
  const league = makeLeagueDto({ status: 'closed', can_manage: true });
  const versions = {
    league_id: league.id,
    status: 'closed' as const,
    versions: [
      makeVersionSummary({
        standings_version: 2,
        cause: 'late_first_confirmation',
        generated_at: '2030-12-25T10:00:00.000000Z',
        confirmation: {
          source: 'AUTO_48H',
          played_at: '2030-12-19T18:00:00.000000Z',
          confirmed_at: '2030-12-25T09:59:00.000000Z'
        }
      }),
      makeVersionSummary()
    ],
    next_before_version: null
  };
  const view = (
    standings: ReturnType<typeof makeFinalStandings>,
    props: Partial<ComponentProps<typeof LeagueStandingsHistory>> = {}
  ) =>
    render(
      wrap(
        <LeagueStandingsHistory
          league={league}
          standings={standings}
          versions={versions}
          audit={null}
          auditFailed={false}
          onSelect={vi.fn<(version: number | null) => void>()}
          {...props}
        />
      )
    );

  it('explains a late first confirmation truthfully, never as a score correction', () => {
    view(
      makeFinalStandings([ana], {
        standings_version: 2,
        latest_standings_version: 2,
        cause: 'late_first_confirmation'
      })
    );
    expect(screen.getByText('First result confirmed after close')).toBeTruthy();
    const detail = screen.getByText(/was confirmed for the first time/);
    expect(detail.textContent).toContain('Earlier versions stay available');
    expect(screen.queryByText(/correct/i)).toBeNull();
    expect(screen.getByText(/Only matches played up to/)).toBeTruthy();
    expect(screen.queryByText('View latest version')).toBeNull();
  });

  it('lists versions, keeps an older selection and announces the newer one', async () => {
    const onSelect = vi.fn<(version: number | null) => void>();
    view(makeFinalStandings([ana], { standings_version: 1, latest_standings_version: 2 }), {
      onSelect
    });
    const select = screen.getByRole('combobox', { name: 'Final version' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual([
      expect.stringMatching(/^Version 2 · latest · /),
      expect.stringMatching(/^Version 1 · /)
    ]);
    expect(select).toHaveProperty('value', '1');
    expect(screen.getByText(/older final version/)).toBeTruthy();
    expect(screen.getByText(/newer final version is available/)).toBeTruthy();
    await userEvent.selectOptions(select, '2');
    expect(onSelect).toHaveBeenLastCalledWith(null);
    await userEvent.click(screen.getByRole('button', { name: 'View latest version' }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it('selects an older version by number', async () => {
    const onSelect = vi.fn<(version: number | null) => void>();
    view(makeFinalStandings([ana], { standings_version: 2, latest_standings_version: 2 }), {
      onSelect
    });
    await userEvent.selectOptions(screen.getByRole('combobox'), '1');
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('loads earlier versions page by page and survives a failed page', async () => {
    const first = { ...versions, versions: [versions.versions[0]!], next_before_version: 2 };
    mocks.listVersions.mockRejectedValueOnce(new Error('LEAGUE_UNAVAILABLE'));
    mocks.listVersions.mockResolvedValueOnce({
      ...versions,
      versions: [versions.versions[1]!],
      next_before_version: null
    });
    view(makeFinalStandings([ana], { standings_version: 2, latest_standings_version: 2 }), {
      versions: first
    });
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier versions' }));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be loaded');
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier versions' }));
    await waitFor(() =>
      expect(screen.getByRole('combobox').querySelectorAll('option')).toHaveLength(2)
    );
    expect(mocks.listVersions).toHaveBeenLastCalledWith({
      data: { league_id: league.id, before_version: 2 }
    });
    expect(screen.queryByRole('button', { name: 'Show earlier versions' })).toBeNull();
  });

  it('degrades when the history is unavailable and marks reconstructed finals', () => {
    view(makeFinalStandings([ana]), { versions: null });
    expect(screen.getByRole('alert').textContent).toContain('Version history could not be loaded');
    expect(screen.getByRole('combobox').querySelectorAll('option')).toHaveLength(1);
    cleanup();
    view(makeFinalStandings([ana], { cause: 'reconstruction' }), {
      versions: {
        ...versions,
        versions: [makeVersionSummary({ cause: 'reconstruction', basis: 'reconstructed' })]
      }
    });
    expect(screen.getByText(/not published at the time/)).toBeTruthy();
  });

  it('shows the audit trail with translated reasons to owner/Admin', () => {
    view(makeFinalStandings([ana]), {
      audit: {
        league_id: league.id,
        events: [
          {
            action: 'standings_revised',
            actor_id: null,
            system_reason: 'late_first_confirmation',
            occurred_at: '2030-12-25T10:00:00.000000Z',
            details: { standings_version: 2 }
          },
          {
            action: 'closed',
            actor_id: STANDING_USER_A,
            system_reason: null,
            occurred_at: '2030-12-21T10:00:00.000000Z',
            details: { standings_version: 1 }
          }
        ]
      }
    });
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items[0]!.textContent).toContain('Standings revised');
    expect(items[0]!.textContent).toContain('first result confirmed after close (automatic)');
    expect(items[0]!.textContent).toContain('version 2');
    expect(items[1]!.textContent).toContain('by an owner or Admin');
  });
  it('does not attribute a participant confirmation to an owner or Admin', () => {
    view(makeFinalStandings([ana]), {
      audit: {
        league_id: league.id,
        events: [
          {
            action: 'standings_revised',
            actor_id: STANDING_USER_B,
            system_reason: null,
            occurred_at: '2030-12-25T10:00:00.000000Z',
            details: { standings_version: 2 }
          }
        ]
      }
    });
    const [item] = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(item!.textContent).toContain('after a result confirmed by a member');
    expect(item!.textContent).not.toContain('owner or Admin');
  });

  it('moves focus to the completion status when the last page removes the load button', async () => {
    const first = { ...versions, versions: [versions.versions[0]!], next_before_version: 2 };
    mocks.listVersions.mockResolvedValueOnce({
      ...versions,
      versions: [versions.versions[1]!],
      next_before_version: null
    });
    view(makeFinalStandings([ana], { standings_version: 2, latest_standings_version: 2 }), {
      versions: first
    });
    const button = screen.getByRole('button', { name: 'Show earlier versions' });
    button.focus();
    await userEvent.click(button);
    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('All earlier versions are loaded.');
    expect(document.activeElement).toBe(status);
    expect(screen.queryByRole('button', { name: 'Show earlier versions' })).toBeNull();
  });

  it('retries an unavailable history without discarding the displayed snapshot', async () => {
    mocks.listVersions.mockResolvedValueOnce(versions);
    view(makeFinalStandings([ana], { standings_version: 2, latest_standings_version: 2 }), {
      versions: null
    });
    expect(screen.getByRole('alert').textContent).toContain('Version history could not be loaded');
    expect(screen.getByText(/Published Dec/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.getByRole('combobox').querySelectorAll('option')).toHaveLength(2)
    );
    expect(mocks.listVersions).toHaveBeenCalledWith({
      data: { league_id: league.id, before_version: null }
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/Published Dec/)).toBeTruthy();
  });

  it('keeps the unavailable history retryable when the retry fails too', async () => {
    mocks.listVersions.mockRejectedValueOnce(new Error('LEAGUE_UNAVAILABLE'));
    view(makeFinalStandings([ana]), { versions: null });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mocks.listVersions).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('alert').textContent).toContain('Version history could not be loaded');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('shows a retryable audit error to a manager and recovers on retry', async () => {
    mocks.getAudit.mockResolvedValueOnce({
      league_id: league.id,
      events: [
        {
          action: 'closed',
          actor_id: STANDING_USER_A,
          system_reason: null,
          occurred_at: '2030-12-21T10:00:00.000000Z',
          details: { standings_version: 1 }
        }
      ]
    });
    view(makeFinalStandings([ana]), { auditFailed: true });
    expect(screen.getByRole('alert').textContent).toContain('audit trail could not be loaded');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    const items = await screen.findAllByRole('listitem');
    expect(items[0]!.textContent).toContain('by an owner or Admin');
    expect(screen.queryByText(/audit trail could not be loaded/)).toBeNull();
    expect(mocks.getAudit).toHaveBeenCalledWith({ data: { league_id: league.id } });
  });

  it('shows no audit section to a viewer who may not see it', () => {
    view(makeFinalStandings([ana]), { audit: null, auditFailed: false });
    expect(screen.queryByText('Audit trail')).toBeNull();
  });

  describe('recovered state and focus', () => {
    const auditResult = {
      league_id: league.id,
      events: [
        {
          action: 'closed' as const,
          actor_id: STANDING_USER_A,
          system_reason: null,
          occurred_at: '2030-12-21T10:00:00.000000Z',
          details: { standings_version: 1 }
        }
      ]
    };
    const element = (
      standings: ReturnType<typeof makeFinalStandings>,
      props: Partial<ComponentProps<typeof LeagueStandingsHistory>> = {}
    ) =>
      wrap(
        <LeagueStandingsHistory
          league={league}
          standings={standings}
          versions={versions}
          audit={null}
          auditFailed={false}
          onSelect={vi.fn<(version: number | null) => void>()}
          {...props}
        />
      );

    it('does not carry a recovered audit into another League or hide its later failure', async () => {
      mocks.getAudit.mockResolvedValueOnce(auditResult);
      const standings = makeFinalStandings([ana]);
      const rendered = render(element(standings, { auditFailed: true }));
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await screen.findAllByRole('listitem');

      const other = { ...league, id: 'other-league' };
      rendered.rerender(element(makeFinalStandings([ana]), { league: other, auditFailed: true }));
      expect(screen.queryAllByRole('listitem')).toHaveLength(0);
      expect(screen.getByRole('alert').textContent).toContain('audit trail could not be loaded');
    });

    it('re-raises the audit alert when a newer loader result fails after a recovery', async () => {
      mocks.getAudit.mockResolvedValueOnce(auditResult);
      const rendered = render(element(makeFinalStandings([ana]), { auditFailed: true }));
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await screen.findAllByRole('listitem');
      rendered.rerender(element(makeFinalStandings([ana]), { auditFailed: true }));
      expect(screen.queryAllByRole('listitem')).toHaveLength(0);
      expect(screen.getByRole('alert').textContent).toContain('audit trail could not be loaded');
    });

    it('resets the completion state when the first page is replaced', async () => {
      const first = { ...versions, versions: [versions.versions[0]!], next_before_version: 2 };
      mocks.listVersions.mockResolvedValueOnce({
        ...versions,
        versions: [versions.versions[1]!],
        next_before_version: null
      });
      const standings = makeFinalStandings([ana], {
        standings_version: 2,
        latest_standings_version: 2
      });
      const rendered = render(element(standings, { versions: first }));
      await userEvent.click(screen.getByRole('button', { name: 'Show earlier versions' }));
      expect((await screen.findByRole('status')).textContent).toBe(
        'All earlier versions are loaded.'
      );
      rendered.rerender(element(standings, { versions: { ...first } }));
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.getByRole('button', { name: 'Show earlier versions' })).toBeTruthy();
    });

    it('moves focus to the version selector after a successful history retry', async () => {
      mocks.listVersions.mockResolvedValueOnce(versions);
      view(makeFinalStandings([ana], { standings_version: 2, latest_standings_version: 2 }), {
        versions: null
      });
      const button = screen.getByRole('button', { name: 'Try again' });
      button.focus();
      await userEvent.click(button);
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Final version' }))
      );
    });

    it('ignores a delayed retry that completes after the League changed', async () => {
      let finish: (value: typeof auditResult) => void = () => {};
      mocks.getAudit.mockReturnValueOnce(
        new Promise<typeof auditResult>((resolve) => {
          finish = resolve;
        })
      );
      const standings = makeFinalStandings([ana]);
      const rendered = render(element(standings, { auditFailed: true }));
      const button = screen.getByRole('button', { name: 'Try again' });
      button.focus();
      await userEvent.click(button);

      const other = { ...league, id: 'other-league' };
      rendered.rerender(element(makeFinalStandings([ana]), { league: other, auditFailed: true }));
      const selector = screen.getByRole('combobox', { name: 'Final version' });
      selector.focus();
      finish(auditResult);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy());

      expect(screen.queryAllByRole('listitem')).toHaveLength(0);
      expect(document.activeElement).toBe(selector);
    });

    it('still transfers focus when a delayed retry completes in the same generation', async () => {
      let finish: (value: typeof auditResult) => void = () => {};
      mocks.getAudit.mockReturnValueOnce(
        new Promise<typeof auditResult>((resolve) => {
          finish = resolve;
        })
      );
      const standings = makeFinalStandings([ana]);
      render(element(standings, { auditFailed: true }));
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      finish(auditResult);
      await screen.findAllByRole('listitem');
      const heading = screen.getByRole('heading', { name: 'Audit trail' });
      await waitFor(() => expect(document.activeElement).toBe(heading));
    });

    it('moves focus to the audit heading after a successful audit retry', async () => {
      mocks.getAudit.mockResolvedValueOnce(auditResult);
      view(makeFinalStandings([ana]), { auditFailed: true });
      const button = screen.getByRole('button', { name: 'Try again' });
      button.focus();
      await userEvent.click(button);
      const heading = await screen.findByRole('heading', { name: 'Audit trail' });
      await waitFor(() => expect(document.activeElement).toBe(heading));
    });
  });
});
