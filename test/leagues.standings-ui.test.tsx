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
import { LEAGUE_STANDINGS_CAUSES } from '../src/features/leagues/league-standings-contracts';
import { LeagueAudit } from '../src/features/leagues/LeagueAudit';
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
      ['2', 'Bia (you)', '3', '1–2–01 win, 2 losses, 0 draws', '\u22122'],
      ['3', 'Caro1 to qualify', '1', '0–1–00 wins, 1 loss, 0 draws', '\u22122']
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

  it.each([
    ['es', 'Caro (tú)falta 1 para optar'],
    ['pt-BR', 'Caro (você)falta 1 para concorrer']
  ] as const)('counts one match to qualify in the singular in %s', (locale, cell) => {
    const standings = makeLiveStandings([ana, tiedLow(STANDING_USER_C, 'Caro')]);
    render(
      wrap(<Detail data={active()} standings={standings} viewerId={STANDING_USER_C} />, locale)
    );
    expect(screen.getByRole('rowheader', { name: /Caro/ }).textContent).toBe(cell);
  });

  it('offers a retry for an unavailable reader, under one heading', async () => {
    render(wrap(<Detail data={active()} standingsError="LEAGUE_UNAVAILABLE" />));
    const alert = screen.getByRole('alert');
    const name = "The standings didn't load";
    expect(within(alert).getByRole('heading', { level: 2, name })).toBeTruthy();
    expect(alert.textContent).toContain('Something went wrong');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    expect(mocks.invalidate).toHaveBeenCalledWith({ sync: true });
    expect(title()).toBe('Autumn League');
  });

  it.each([
    ['es', 'La clasificación no se ha cargado'],
    ['pt-BR', 'A classificação não carregou']
  ] as const)('names what did not load in %s', (locale, name) => {
    render(wrap(<Detail data={active()} standingsError="LEAGUE_UNAVAILABLE" />, locale));
    expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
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
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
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
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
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
    expect(title()).toBe('Ana won Autumn League');
    expect(screen.getByRole('heading', { name: 'Final standings' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'League statistics' })).toBeTruthy();
    cleanup();

    render(wrap(<Detail data={closed()} standings={makeFinalStandings([])} />));
    expect(title()).toBe('Autumn League ended without results');
    expect(screen.getByText('No results in this league')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    cleanup();

    // The League says closed but the standings are still live: never show it as final.
    render(wrap(<Detail data={closed()} standings={makeLiveStandings([ana])} />));
    expect(title()).toBe('Autumn League');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('says that a version in the address does not exist, over the current table', () => {
    render(wrap(<Detail data={closed()} standings={makeFinalStandings([ana])} unknownVersion />));
    const notice = screen.getByText(
      "That version of the table doesn't exist. This is the current one."
    );
    expect(notice.closest('output')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Final standings' })).toBeTruthy();
  });
});

const player = (
  id: string,
  name: string | null,
  position: number,
  overrides: Parameters<typeof makeStandingEntry>[0] = {}
) =>
  makeStandingEntry({
    user_id: id,
    display_name: name,
    position,
    wins: 10 - position,
    ...overrides
  });
const short = { award_eligible: false, matches_remaining: 1 };
const podiumOf = () => {
  const list = screen
    .queryAllByRole('list')
    .find((item) => item.tagName === 'OL' && item.textContent.includes('place'));
  return list
    ? within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    : null;
};

describe('final standings of one version', () => {
  const view = (
    entries: ReturnType<typeof makeStandingEntry>[],
    viewerId: string | null = null,
    locale: Locale = 'en',
    data = closed()
  ) =>
    render(
      wrap(
        <Detail data={data} standings={makeFinalStandings(entries)} viewerId={viewerId} />,
        locale
      )
    );

  it('names the winner and three on the podium, which already says where the viewer is', () => {
    view(
      [
        player('a', 'Sofía Torres', 1),
        player('b', 'Carlos Díaz', 2),
        player('me', 'Thiago Reis', 3, { set_differential: -1 }),
        player('d', 'Marta Pérez', 4, short)
      ],
      'me'
    );
    expect(title()).toBe('Sofía won Autumn League');
    expect(screen.getByText('Oct 1 – Dec 20 · 4 players')).toBeTruthy();
    expect(screen.queryByText(/You finished/)).toBeNull();
    expect(podiumOf()).toEqual([
      '1st placeSTSofía9 wins1',
      '2nd placeCDCarlos8 wins2',
      '3rd placeTRYou7 wins3'
    ]);
    const table = screen.getByRole('table', { name: 'Final standings' });
    expect(table.textContent).toContain("Marta PérezDidn't qualify");
    // A real minus sign, not a hyphen.
    expect(table.textContent).toContain('\u22121');
    expect(screen.getByText(/The award needed 2 matches\./)).toBeTruthy();
  });

  it.each([
    ['below the podium', [1, 2, 3, 4], '4th'],
    // Four on three places: no podium is drawn.
    ['on a podium that is not drawn', [1, 1, 1, 1], '1st']
  ])('says where the viewer finished when they are %s', (_, places, place) => {
    view(
      places.map((position, index) =>
        player(index === 3 ? 'me' : String(index), `Player ${index}`, position)
      ),
      'me'
    );
    expect(screen.getByText(`You finished ${place}. Oct 1 – Dec 20 · 4 players`)).toBeTruthy();
  });

  it('never calls a player below the minimum the winner, and closes up the podium', () => {
    view([player('a', 'Ana', 1, short), player('b', 'Bia', 2), player('c', 'Caro', 3)]);
    expect(title()).toBe('Bia won Autumn League');
    expect(podiumOf()).toEqual(['1st placeBBia8 wins1', '2nd placeCCaro7 wins2']);
    // The table keeps its own places.
    expect(screen.getByRole('table').textContent).toMatch(/^.*1AnaDidn't qualify.*2Bia/);
  });

  it('gives shared places the same number and names everyone', () => {
    view([player('a', 'Sofía', 1), player('b', 'Miguel', 1), player('c', 'Caro', 3)]);
    expect(title()).toBe('Sofía and Miguel won Autumn League');
    expect(podiumOf()?.map((text) => text.slice(0, 9))).toEqual([
      '1st place',
      '1st place',
      '3rd place'
    ]);
  });

  it('leaves the podium out when four share first place', () => {
    view(['Ana', 'Bia', 'Caro', 'Dani'].map((name) => player(name, name, 1)));
    expect(title()).toBe('Ana, Bia, Caro, and Dani won Autumn League');
    expect(podiumOf()).toBeNull();
  });

  it.each([1, 2])('draws a podium for %i players', (count) => {
    view([player('a', 'Ana', 1), player('b', 'Bia', 2)].slice(0, count));
    expect(podiumOf()).toHaveLength(count);
  });

  it('has no winner and no podium when nobody qualified', () => {
    view([player('a', 'Ana', 1, short), player('b', 'Bia', 2, short)]);
    expect(title()).toBe('Autumn League ended without a winner');
    expect(podiumOf()).toBeNull();
    expect(screen.getByText(/You have no row in this table/)).toBeTruthy();
  });

  it('has no results when nobody played, and no statistics to open', () => {
    view([player('a', 'Ana', 1, { matches: 0, wins: 0, ...short })]);
    expect(title()).toBe('Autumn League ended without results');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('link', { name: 'League statistics' })).toBeNull();
  });

  it.each([
    ['en', 'Former player won Autumn League'],
    ['pt-BR', 'Ex-jogador venceu a Autumn League'],
    ['es', 'Antiguo jugador ganó Autumn League']
  ] as const)('names an erased winner in %s', (locale, expected) => {
    view([player('a', null, 1)], null, locale);
    const name = createI18n(locale).t('player.formerPlayer');
    expect(title()).toBe(expected.replace(/^(Former player|Ex-jogador|Antiguo jugador)/, name));
  });

  it('keeps the facts of the League under "About this league"', async () => {
    view([ana], null, 'en', closed({ description: 'Ranked only.' }));
    await userEvent.click(screen.getByRole('button', { name: 'About this league' }));
    const about = screen.getByRole('main').textContent;
    for (const fact of ['Ranked only.', 'Alex Rivera', 'Europe/Madrid', 'end date reached'])
      expect(about).toContain(fact);
    for (const extra of ['Community', 'Skill level is never used', 'This table was published on'])
      expect(about).not.toContain(extra);
  });

  it.each([
    ['member', true],
    ['former_participant', false]
  ] as const)("gives a %s the community's own parts: %s", (access, sees) => {
    const data = closed({ can_manage: false });
    render(
      wrap(
        <Detail
          data={{ ...data, access_mode: access }}
          standings={makeFinalStandings([ana, bia])}
          viewerId={bia.user_id}
        />
      )
    );
    expect(Boolean(screen.queryByRole('link', { name: 'League statistics' }))).toBe(sees);
    expect(Boolean(screen.queryByRole('button', { name: 'About this league' }))).toBe(sees);
    expect(screen.queryByText(/The award needed/) !== null).toBe(sees);
    expect(podiumOf() !== null).toBe(sees);
    expect(title()).toBe(sees ? 'Ana won Autumn League' : 'You finished 2nd');
    expect(screen.queryByText('Audit trail')).toBeNull();
    expect(screen.queryByText(/no longer a member of Pádel & Amigos/) === null).toBe(sees);
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs.includes('/matches/past')).toBe(!sees);
    expect(hrefs).toHaveLength(sees ? 2 : 1);
  });

  it('keeps heading, podium and table on an older version, with one way back', async () => {
    const standings = makeFinalStandings([player('a', 'Bia', 1)], {
      standings_version: 1,
      latest_standings_version: 2
    });
    render(wrap(<Detail data={closed()} standings={standings} />));
    expect(title()).toBe('Bia won Autumn League');
    expect(podiumOf()).toEqual(['1st placeBBia9 wins1']);
    expect(screen.getByText('You are viewing an older final version.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'View latest version' }));
    const search = mocks.navigate.mock.calls[0]?.[0].search;
    expect(search?.({ version: 1 })).toEqual({ version: undefined });
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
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
  const second = {
    standings_version: 2,
    latest_standings_version: 2,
    cause: 'late_first_confirmation' as const
  };
  type Props = ComponentProps<typeof LeagueStandingsHistory>;
  const element = (standings: ReturnType<typeof makeFinalStandings>, props: Partial<Props> = {}) =>
    wrap(
      <LeagueStandingsHistory
        league={league}
        standings={standings}
        versions={versions}
        ownPositions={[]}
        asOf="2030-12-30T12:00:00.000Z"
        onSelect={vi.fn<(version: number | null) => void>()}
        headingRef={{ current: null }}
        {...props}
      />
    );
  const view = (standings: ReturnType<typeof makeFinalStandings>, props: Partial<Props> = {}) =>
    render(element(standings, props));
  const row = (name: string | RegExp) => screen.getByRole('button', { name });
  const options = () =>
    within(screen.getByRole('dialog'))
      .getAllByRole('radio')
      .map((radio) => radio.textContent);

  it('has no row about a table with a single version', () => {
    view(makeFinalStandings([ana]));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says what changed the table and when, and how the viewer moved', () => {
    view(makeFinalStandings([ana], { ...second, cause: 'result_amendment' }), {
      ownPositions: [
        { standings_version: 2, position: 3 },
        { standings_version: 1, position: 4 }
      ]
    });
    const about = row('Corrected on Dec 21');
    expect(about.textContent).toContain('The new result moved you up to 3rd');
    expect(about.getAttribute('aria-haspopup')).toBe('dialog');
  });

  it.each([
    ['late_first_confirmation', 'Updated on Dec 21', 'A result was confirmed late'],
    ['result_amendment', 'Corrected on Dec 21', 'A result was corrected'],
    ['result_void', 'Corrected on Dec 21', 'A result was removed'],
    ['repair', 'Recalculated on Dec 21', 'The table was recalculated'],
    ['reconstruction', 'Recalculated on Dec 21', 'The table was recalculated']
  ] as const)('has its own text for %s', (cause, heading, meta) => {
    view(makeFinalStandings([ana], { ...second, cause }));
    expect(row(heading).textContent).toContain(meta);
  });

  it.each(['en', 'pt-BR', 'es'] as const)('translates every cause in %s', (locale) => {
    const { t } = createI18n(locale);
    for (const cause of LEAGUE_STANDINGS_CAUSES)
      for (const key of [`leagues.history.cause.${cause}`, `leagues.history.meta.${cause}`])
        expect(t(key)).not.toBe(key);
  });

  it('lists every version newest first and shows the chosen one only on request', async () => {
    const onSelect = vi.fn<(version: number | null) => void>();
    view(makeFinalStandings([ana], second), {
      onSelect,
      ownPositions: [
        { standings_version: 2, position: 3 },
        { standings_version: 1, position: 4 }
      ]
    });
    await userEvent.click(row(/Updated on/));
    expect(await screen.findByRole('dialog', { name: 'Two versions of the table' })).toBeTruthy();
    expect(options()).toEqual([
      'Current tableDec 25 · a result played on Dec 19 was confirmed late. You are 3rd.',
      'First final tableDec 21 · when the league closed. You were 4th.'
    ]);
    await userEvent.click(screen.getByRole('radio', { name: 'First final table' }));
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Show first final table' }));
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('goes back to the latest from an older selection', async () => {
    const onSelect = vi.fn<(version: number | null) => void>();
    view(makeFinalStandings([ana], { standings_version: 1, latest_standings_version: 2 }), {
      onSelect
    });
    await userEvent.click(row('First final table'));
    await userEvent.click(await screen.findByRole('radio', { name: 'Current table' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show current table' }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('marks a table that was rebuilt afterwards', () => {
    view(makeFinalStandings([ana], { cause: 'reconstruction' }), {
      versions: {
        ...versions,
        versions: [makeVersionSummary({ cause: 'reconstruction', basis: 'reconstructed' })]
      }
    });
    expect(screen.getByText(/not published at the time/)).toBeTruthy();
  });

  const first = { ...versions, versions: [versions.versions[0]!], next_before_version: 2 };
  const rest = { ...versions, versions: [versions.versions[1]!], next_before_version: null };

  it('loads earlier versions page by page, survives a failed page and moves focus', async () => {
    mocks.listVersions.mockRejectedValueOnce(new Error('LEAGUE_UNAVAILABLE'));
    mocks.listVersions.mockResolvedValueOnce(rest);
    view(makeFinalStandings([ana], second), { versions: first });
    await userEvent.click(row(/Updated on/));
    await userEvent.click(await screen.findByRole('button', { name: 'Show earlier versions' }));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be loaded');
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier versions' }));
    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('All earlier versions are loaded.');
    await waitFor(() => expect(document.activeElement).toBe(status));
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(mocks.listVersions).toHaveBeenLastCalledWith({
      data: { league_id: league.id, before_version: 2 }
    });
    expect(screen.queryByRole('button', { name: 'Show earlier versions' })).toBeNull();
  });

  it('retries an unavailable history and moves focus to its row', async () => {
    mocks.listVersions.mockRejectedValueOnce(new Error('LEAGUE_UNAVAILABLE'));
    mocks.listVersions.mockResolvedValueOnce(versions);
    view(makeFinalStandings([ana], second), { versions: null });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Version history could not be loaded');
    // The retry is the action of the notice, not a button loose under a line of text.
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mocks.listVersions).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(document.activeElement).toBe(row(/Updated on/));
    expect(mocks.listVersions).toHaveBeenLastCalledWith({
      data: { league_id: league.id, before_version: null }
    });
  });
});

describe('audit trail', () => {
  const league = makeLeagueDto({ status: 'closed', can_manage: true });
  const result = {
    league_id: league.id,
    events: [
      {
        action: 'standings_revised' as const,
        actor_id: STANDING_USER_B,
        system_reason: null,
        occurred_at: '2030-12-25T10:00:00.000000Z',
        details: { standings_version: 2 }
      },
      {
        action: 'closed' as const,
        actor_id: STANDING_USER_A,
        system_reason: null,
        occurred_at: '2030-12-21T10:00:00.000000Z',
        details: { standings_version: 1 }
      }
    ]
  };
  type Props = ComponentProps<typeof LeagueAudit>;
  const element = (props: Partial<Props> = {}) =>
    wrap(
      <LeagueAudit
        league={league}
        standings={makeFinalStandings([ana])}
        audit={null}
        failed={false}
        asOf="2030-12-30T12:00:00.000Z"
        {...props}
      />
    );
  const openTrail = () => userEvent.click(screen.getByRole('button', { name: 'Audit trail' }));
  const retry = () => userEvent.click(screen.getByRole('button', { name: 'Try again' }));

  it('is closed until asked for and tells who did what', async () => {
    render(element({ audit: result }));
    expect(screen.queryByRole('listitem')).toBeNull();
    await openTrail();
    const [revised, closedEvent] = screen.getAllByRole('listitem');
    expect(revised!.textContent).toContain('after a result confirmed by a member · version 2');
    expect(revised!.textContent).not.toContain('owner or Admin');
    expect(closedEvent!.textContent).toContain('League closed');
    expect(closedEvent!.textContent).toContain('by an owner or Admin');
  });

  it('writes the hour without a leading zero', async () => {
    render(
      element({
        audit: {
          ...result,
          events: [{ ...result.events[0]!, occurred_at: '2030-12-25T17:38:00.000000Z' }]
        }
      })
    );
    await openTrail();
    expect(screen.getByRole('listitem').textContent).toContain('Dec 25, 6:38 PM');
  });

  it('translates a system reason', async () => {
    render(
      element({
        audit: {
          ...result,
          events: [{ ...result.events[0]!, system_reason: 'late_first_confirmation' }]
        }
      })
    );
    await openTrail();
    expect(screen.getByRole('listitem').textContent).toContain(
      'first result confirmed after close (automatic)'
    );
  });

  it('is not there for a viewer who may not see it, nor when it is empty', () => {
    render(element());
    expect(screen.queryByText('Audit trail')).toBeNull();
    cleanup();
    render(element({ audit: { league_id: league.id, events: [] } }));
    expect(screen.queryByText('Audit trail')).toBeNull();
  });

  it('retries a failed read and moves focus to the trail', async () => {
    mocks.getAudit.mockRejectedValueOnce(new Error('LEAGUE_UNAVAILABLE'));
    mocks.getAudit.mockResolvedValueOnce(result);
    render(element({ failed: true }));
    await openTrail();
    expect(screen.getByRole('alert').textContent).toContain('audit trail could not be loaded');
    await retry();
    await waitFor(() => expect(mocks.getAudit).toHaveBeenCalledTimes(1));
    await retry();
    const items = await screen.findAllByRole('listitem');
    expect(document.activeElement).toContain(items[0]!);
    expect(mocks.getAudit).toHaveBeenLastCalledWith({ data: { league_id: league.id } });
  });

  it('does not carry a recovered trail into a newer loader result', async () => {
    mocks.getAudit.mockResolvedValueOnce(result);
    const rendered = render(element({ failed: true }));
    await openTrail();
    await retry();
    await screen.findAllByRole('listitem');
    rendered.rerender(element({ failed: true, league: { ...league, id: 'other-league' } }));
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toContain('audit trail could not be loaded');
  });

  it('ignores a delayed retry that completes after the League changed', async () => {
    let finish: (value: typeof result) => void = () => {};
    mocks.getAudit.mockReturnValueOnce(
      new Promise<typeof result>((resolve) => {
        finish = resolve;
      })
    );
    const rendered = render(element({ failed: true }));
    await openTrail();
    await retry();
    rendered.rerender(element({ failed: true, league: { ...league, id: 'other-league' } }));
    const trigger = screen.getByRole('button', { name: 'Audit trail' });
    trigger.focus();
    finish(result);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy());
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(document.activeElement).toBe(trigger);
  });
});
