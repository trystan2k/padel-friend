/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps, ReactNode } from 'react';
import { createI18n, type Locale } from '../src/i18n/config';
import type {
  HistoryItem,
  HistoryStatus,
  HistoryView
} from '../src/features/statistics/statistics-history-contracts';

const mocks = vi.hoisted(() => ({ history: vi.fn<(...args: unknown[]) => Promise<unknown>>() }));
vi.mock('../src/features/statistics/statistics-history.functions', () => ({
  getStatisticsHistory: mocks.history
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    params,
    search: _search,
    ...props
  }: {
    children?: ReactNode;
    to: string;
    params?: Record<string, string>;
    search?: unknown;
  }) => (
    <a
      {...props}
      href={Object.entries(params ?? {}).reduce(
        (path, [key, value]) => path.replace(`$${key}`, value),
        to
      )}
    >
      {children}
    </a>
  )
}));
import { MatchHistory } from '../src/features/statistics/MatchHistory';
import { ConfirmedGroupDetail } from '../src/features/statistics/ConfirmedGroupDetail';
import { decodeGroupDetail } from '../src/features/statistics/statistics-decoders';
import type { ReportMatch } from '../src/features/statistics/ConfirmedGroupDetail';
import type { GroupDetail } from '../src/features/statistics/statistics-history-contracts';
import { levelSummary } from '../src/features/notifications/notification-level';

const id = '11111111-1111-4111-8111-111111111111';
const filters = {
  communityId: null,
  leagueId: null,
  type: 'all' as const,
  from: null,
  through: null
};
function item(status: HistoryStatus, index: number): HistoryItem {
  const confirmed = status === 'played' || status === 'incomplete';
  const group = confirmed || status === 'pending' || status === 'disputed';
  const gid = group ? id : null;
  return {
    key: String(index),
    kind: group ? 'group' : 'event',
    event_id: id,
    group_number: group ? 1 : null,
    game_group_id: gid,
    status,
    match_type: index % 2 ? 'friendly' : 'competitive',
    community_id: id,
    community_name: 'Club',
    league_id: null,
    league_name: null,
    venue_name: 'Court',
    timezone: 'UTC',
    sort_at: '2030-01-01T12:00:00Z',
    played_at: group ? '2030-01-01T12:00:00Z' : null,
    viewer_side: group ? 'team_a' : null,
    outcome: status === 'played' ? 'win' : null,
    classification: confirmed ? (status === 'played' ? 'team_a' : 'incomplete') : null,
    sets: confirmed ? [{ position: 1, team_a_games: 6, team_b_games: 4, completed: true }] : null,
    sets_a: confirmed ? 1 : null,
    sets_b: confirmed ? 0 : null,
    games_a: confirmed ? 6 : null,
    games_b: confirmed ? 4 : null,
    rating_delta: null
  };
}
const page = (items: HistoryItem[], cursor: string | null = null): HistoryView => ({
  items,
  next_cursor: cursor,
  statistics_revision: 1,
  limit: 20
});
const wrap = (node: ReactNode, language: Locale = 'en') => (
  <I18nextProvider i18n={createI18n(language)}>{node}</I18nextProvider>
);
afterEach(() => {
  cleanup();
  mocks.history.mockReset();
});

const history = (
  items: HistoryItem[],
  props: Partial<ComponentProps<typeof MatchHistory>> = {},
  language: Locale = 'en'
) =>
  wrap(
    <MatchHistory
      initial={page(items)}
      filters={filters}
      now="2030-06-01T00:00:00Z"
      playerId={id}
      {...props}
    />,
    language
  );
const row = (entry: Partial<HistoryItem>, status: HistoryStatus = 'played') => ({
  ...item(status, 1),
  ...entry
});
const rowLink = (name: string) => screen.getByRole('link', { name });
const described = (link: HTMLElement) =>
  link
    .getAttribute('aria-describedby')!
    .split(' ')
    .map((part) => document.getElementById(part)!.textContent)
    .join(' ');

describe('match history UI', () => {
  it.each([
    ['played', 'Won with Ana', 'W', 'Tue, Jan 1 · Friendly · Club'],
    ['incomplete', 'Incomplete with Ana', '', 'Tue, Jan 1 · Friendly · Club'],
    ['disputed', 'Disputed', '', 'Tue, Jan 1 · under review · Club'],
    ['pending', 'Waiting for confirmation', '', 'Tue, Jan 1 · Friendly · Club'],
    ['awaiting_result', 'No result yet', '', 'Tue, Jan 1 · Court · Club'],
    ['canceled', 'Cancelled', '', 'Tue, Jan 1 · no result · Club'],
    ['reserve_not_playing', 'Reserve, did not play', '', 'Tue, Jan 1 · group never filled · Club']
  ] as const)('gives %s a title, a sign, facts and a link', (status, title, letter, facts) => {
    render(history([row({ partner: { display_name: 'Ana' } }, status)]));
    const link = rowLink(title);
    expect(described(link).startsWith(facts)).toBe(true);
    expect(link.textContent?.startsWith(letter)).toBe(true);
    // Decided results show a letter; every other status an icon.
    expect(link.querySelector('svg') === null).toBe(letter !== '');
    const confirmed = status === 'played' || status === 'incomplete';
    expect(link.getAttribute('href')).toBe(
      confirmed ? `/matches/${id}/groups/${id}` : `/matches/${id}`
    );
    // A score belongs to a confirmed result only.
    expect(link.textContent?.includes('6\u2060–\u20604')).toBe(confirmed);
  });

  it.each([
    ['win', 'Won', 'W'],
    ['loss', 'Lost', 'L'],
    ['draw', 'Draw', 'D']
  ] as const)('names a %s without a partner name', (outcome, title, letter) => {
    render(history([row({ outcome, partner: { display_name: null } })]));
    expect(rowLink(title).textContent?.startsWith(letter)).toBe(true);
  });

  it.each([
    ['team_a', ['6–4,', '3–6,', '7–6']],
    ['team_b', ['4–6,', '6–3,', '6–7']]
  ] as const)('shows every set from the side of %s', (side, expected) => {
    const sets = [
      [6, 4],
      [3, 6],
      [7, 6]
    ].map(([a, b], index) => ({
      position: index + 1,
      team_a_games: a!,
      team_b_games: b!,
      completed: true
    }));
    render(history([row({ sets, viewer_side: side })]));
    const text = rowLink('Won').textContent.replaceAll('\u2060', '');
    expect(text).toContain(expected.join(''));
  });

  it('shows the level change with its sign, and none when unknown', () => {
    render(
      history([
        row({ key: 'up', rating_delta: 0.06 }),
        row({ key: 'down', outcome: 'loss', rating_delta: -0.04 }),
        row({ key: 'none', outcome: 'draw', rating_delta: null })
      ])
    );
    expect(described(rowLink('Won'))).toContain('Rating +0.06');
    expect(described(rowLink('Lost'))).toContain('Rating −0.04');
    expect(described(rowLink('Draw'))).not.toContain('Rating');
  });

  it('calls a League match Ranked and names the League to assistive technology', () => {
    render(
      history([row({ league_id: id, league_name: 'Autumn League' })], {
        filters: { ...filters, communityId: id }
      })
    );
    expect(described(rowLink('Won'))).toMatch(/^Tue, Jan 1 · Ranked, League: Autumn League /);
    // The chosen community is not repeated on each row.
    expect(rowLink('Won').textContent).not.toContain('Club');
  });

  it('groups by month in the match timezone, with the year when it is not this one', () => {
    render(
      history([
        // Already March in Madrid, still February in UTC.
        row({ key: '1', sort_at: '2030-02-28T23:30:00Z', timezone: 'Europe/Madrid' }),
        row({ key: '2', sort_at: '2030-02-10T12:00:00Z' }),
        row({ key: '3', sort_at: '2029-02-10T12:00:00Z' })
      ])
    );
    expect(screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)).toEqual([
      'March',
      'February',
      'February 2029'
    ]);
    const statistics = screen.getAllByRole('link', { name: 'My statistics' });
    expect(statistics).toHaveLength(1);
    expect(statistics[0]!.getAttribute('href')).toBe(`/players/${id}`);
    expect(
      within(screen.getByRole('region', { name: 'March' })).getAllByRole('listitem')
    ).toHaveLength(1);
  });

  it.each([
    ['pt-BR', 'Vitória com Ana', 'Janeiro', 'V'],
    ['es', 'Victoria con Ana', 'Enero', 'V']
  ] as const)('translates a row and its month in %s', (language, title, month, letter) => {
    render(history([row({ partner: { display_name: 'Ana' } })], {}, language));
    expect(rowLink(title).textContent?.startsWith(letter)).toBe(true);
    expect(screen.getByRole('heading', { level: 2, name: month })).toBeTruthy();
  });

  it('shows the empty state only for a history that was read', () => {
    const empty = <p>Nothing at all</p>;
    render(history([], { empty }));
    expect(screen.getByText('Nothing at all')).toBeTruthy();
    cleanup();
    render(history([], { empty, initial: null, initialError: 'STATISTICS_UNAVAILABLE' }));
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('Nothing at all')).toBeNull();
  });
  it('loads and appends a keyset page on activation', async () => {
    mocks.history.mockResolvedValue({ status: 'ok', value: page([item('disputed', 2)]) });
    render(history([], { initial: page([item('played', 1)], 'cursor') }));
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('link', { name: 'Disputed' })).toBeTruthy();
    expect(rowLink('Won')).toBeTruthy();
    expect(mocks.history).toHaveBeenCalledWith({
      data: { ...filters, limit: 20, includePartner: true, cursor: 'cursor' }
    });
  });
  it('restarts the list after a page from another statistics revision', async () => {
    mocks.history.mockResolvedValue({ status: 'error', code: 'STATISTICS_STALE_REVISION' });
    render(history([], { initial: page([item('played', 1)], 'cursor') }));
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    mocks.history.mockResolvedValue({ status: 'ok', value: page([item('disputed', 2)]) });
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Disputed' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Won' })).toBeNull();
    expect(mocks.history).toHaveBeenLastCalledWith({
      data: { ...filters, limit: 20, includePartner: true }
    });
  });
  it('renders explicitly absent player ratings in confirmed detail', () => {
    const rating = {
      state: 'not_applied',
      reason: 'friendly',
      before_level: null,
      after_level: null,
      delta: null,
      before_reliability: null,
      after_reliability: null,
      expected_score: null
    };
    const player = { user_id: id, display_name: 'Player', is_provisional: false, rating };
    const at = '2030-01-01T12:00:00.000000Z';
    const detail = decodeGroupDetail({
      event_id: id,
      game_group_id: id,
      group_number: 1,
      statistics_revision: 1,
      community: { id, name: 'Club' },
      venue_name: 'Court',
      court_label: null,
      timezone: 'UTC',
      starts_at: at,
      played_at: at,
      played_at_local: '2030-01-01T12:00:00',
      played_at_offset_seconds: 0,
      match_type: 'friendly',
      league: null,
      result: {
        classification: 'draw',
        winner: 'draw',
        sets: [{ position: 1, team_a_games: 2, team_b_games: 1, completed: false }],
        sets_a: 0,
        sets_b: 0,
        games_a: 2,
        games_b: 1
      },
      teams: {
        team_a: [player, { ...player, user_id: '22222222-2222-4222-8222-222222222222' }],
        team_b: [
          { ...player, user_id: '33333333-3333-4333-8333-333333333333' },
          { ...player, user_id: '44444444-4444-4444-8444-444444444444' }
        ]
      },
      rating_state: 'friendly',
      matchup: {
        team_a_strength: null,
        team_b_strength: null,
        team_a_expected: null,
        team_b_expected: null,
        upset: null,
        reason: 'friendly'
      },
      confirmation: {
        source: 'AUTO_48H',
        automatic: true,
        confirmed_at: at,
        effective_at: at,
        approver: null
      },
      submitter: { user_id: id, display_name: 'Player', submitted_at: at },
      correction: { corrected: false, version: 1 },
      timeline: []
    });
    const { rerender } = render(wrap(<ConfirmedGroupDetail detail={detail} />));
    expect(screen.getAllByText('No level change: friendly match')).toHaveLength(5);
    expect(screen.queryByLabelText(/Upset:/)).toBeNull();
    const override = decodeGroupDetail({
      ...detail,
      confirmation: {
        ...detail.confirmation,
        source: 'ADMIN_OVERRIDE',
        automatic: false,
        approver: { user_id: id, display_name: 'Admin' }
      },
      timeline: [
        {
          kind: 'confirmed',
          version: 1,
          occurred_at: at,
          actor: { user_id: id, display_name: 'Admin' },
          source: 'ADMIN_OVERRIDE'
        }
      ]
    });
    rerender(wrap(<ConfirmedGroupDetail detail={override} />));
    expect(screen.getByText('An admin confirmed it')).toBeTruthy();
    expect(screen.getByText('Confirmed by Admin, community admin')).toBeTruthy();
    rerender(
      wrap(
        <ConfirmedGroupDetail
          detail={{ ...detail, matchup: { ...detail.matchup, reason: 'missing_evidence' } }}
        />
      )
    );
    expect(screen.queryByLabelText(/Upset:/)).toBeNull();
    expect(screen.getByText('Level change not available')).toBeTruthy();
    rerender(
      wrap(
        <ConfirmedGroupDetail
          detail={{
            ...detail,
            matchup: {
              team_a_strength: 3,
              team_b_strength: 5,
              team_a_expected: 0.3,
              team_b_expected: 0.7,
              upset: true,
              reason: null
            }
          }}
        />
      )
    );
    expect(screen.getByLabelText('Upset: the winning team was less likely to win')).toBeTruthy();
    expect(screen.queryByText('0.00')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to match' })).toBeTruthy();
  });
});

describe('match report (Pencil BcpYH)', () => {
  const at = '2030-01-01T12:00:00.000000Z';
  const ids = [
    id,
    ...['2', '3', '4'].map(
      (n) =>
        n.repeat(8) +
        '-' +
        n.repeat(4) +
        '-4' +
        n.repeat(3) +
        '-8' +
        n.repeat(3) +
        '-' +
        n.repeat(12)
    )
  ];
  const player = (index: number, name: string) => ({
    user_id: ids[index]!,
    display_name: name,
    is_provisional: false,
    rating: {
      state: 'applied',
      reason: null,
      before_level: 3.8,
      after_level: 3.9,
      delta: 0.1,
      before_reliability: 60,
      after_reliability: 62,
      expected_score: 0.5
    }
  });
  const detail = () =>
    decodeGroupDetail({
      event_id: id,
      game_group_id: id,
      group_number: 1,
      statistics_revision: 1,
      community: { id, name: 'Club' },
      venue_name: 'Padel Indoor',
      court_label: null,
      timezone: 'UTC',
      starts_at: at,
      played_at: at,
      played_at_local: '2030-01-01T12:00:00',
      played_at_offset_seconds: 0,
      match_type: 'competitive',
      league: null,
      result: {
        classification: 'team_a',
        winner: 'team_a',
        sets: [
          { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
          { position: 2, team_a_games: 3, team_b_games: 6, completed: true },
          { position: 3, team_a_games: 6, team_b_games: 3, completed: true }
        ],
        sets_a: 2,
        sets_b: 1,
        games_a: 15,
        games_b: 13
      },
      teams: {
        team_a: [player(0, 'Thiago'), player(1, 'Ana')],
        team_b: [player(2, 'Pedro'), player(3, 'Carlos')]
      },
      rating_state: 'applied',
      matchup: {
        team_a_strength: 3.9,
        team_b_strength: 4,
        team_a_expected: 0.45,
        team_b_expected: 0.55,
        upset: false,
        reason: null
      },
      confirmation: {
        source: 'MANUAL',
        automatic: false,
        confirmed_at: at,
        effective_at: at,
        approver: { user_id: ids[2]!, display_name: 'Pedro' }
      },
      submitter: { user_id: ids[0]!, display_name: 'Thiago', submitted_at: at },
      correction: { corrected: false, version: 1 },
      timeline: []
    });

  const report = (
    overrides: Partial<GroupDetail> = {},
    props: Partial<Omit<ComponentProps<typeof ConfirmedGroupDetail>, 'detail'>> = {},
    language: Locale = 'en'
  ) => wrap(<ConfirmedGroupDetail detail={{ ...detail(), ...overrides }} {...props} />, language);
  const seen = (callerId: string | null, extra: Partial<ReportMatch> = {}): ReportMatch => ({
    callerId,
    creatorId: 'somebody-else',
    isAdmin: false,
    amendments: [],
    amendmentsError: false,
    ...extra
  });
  const h1 = () => screen.getByRole('heading', { level: 1 }).textContent;
  const about = () => screen.getByRole('region', { name: 'About this result' });
  const straight = () => ({
    ...detail().result,
    sets: [
      { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
      { position: 2, team_a_games: 6, team_b_games: 3, completed: true }
    ],
    sets_a: 2,
    sets_b: 0,
    games_a: 12,
    games_b: 7
  });

  it.each([
    ['en', 0, 'You won 2–0', '12 games to 7, with Ana.'],
    ['en', 1, 'You won 2–0', '12 games to 7, with Thiago.'],
    ['en', 2, 'You lost 0–2', '7 games to 12, with Carlos.'],
    ['en', null, 'Thiago and Ana won 2–0', '12 games to 7.'],
    ['es', 0, 'Ganaste 2–0', '12 juegos a 7, con Ana.'],
    ['pt-BR', 0, 'Você venceu por 2–0', null]
  ] as const)('heads the report in %s for viewer %s', (language, index, heading, body) => {
    render(
      report(
        { result: straight() },
        { match: seen(index === null ? 'an-onlooker' : ids[index]!) },
        language
      )
    );
    expect(h1()).toBe(heading);
    // The body is checked where the copy has one.
    expect(screen.queryByText(body ?? heading)).toBeTruthy();
  });

  it('names draws and incomplete matches, and a deleted player without a name', () => {
    const drawn = { ...straight(), classification: 'draw' as const, sets_a: 1, sets_b: 1 };
    const view = render(report({ result: drawn }, { match: seen(ids[0]!) }));
    expect(h1()).toBe('Draw, 1–1');
    view.rerender(report({ result: { ...straight(), classification: 'incomplete' } }));
    expect(h1()).toBe('Incomplete match');
    const { team_a, team_b } = detail().teams;
    view.rerender(
      report({
        result: straight(),
        teams: { team_a: [{ ...team_a[0]!, display_name: null }, team_a[1]!], team_b }
      })
    );
    expect(h1()).toBe('Player and Ana won 2–0');
  });

  it('heads the viewer\'s own card under "More details" with "You"', () => {
    render(report({}, { match: seen(ids[0]!) }));
    const more = screen.getByRole('button', { name: 'More details' }).parentElement!;
    const headings = within(more)
      .getAllByRole('heading', { level: 4, hidden: true })
      .map((heading) => heading.textContent);
    expect(headings[0]).toBe('You');
    expect(headings.filter((heading) => heading === 'You')).toHaveLength(1);
    expect(headings).not.toContain('Thiago');
  });

  it('shows the official level change of the viewer only when there is one', () => {
    const view = render(report({}, { match: seen(ids[0]!) }));
    expect(screen.getByText(levelSummary(createI18n('en').t, 'en', 3.8, 3.9))).toBeTruthy();
    const level = () => screen.queryByText('Your level', { selector: 'span' });
    expect(level()).toBeTruthy();
    view.rerender(report({}, { match: seen('an-onlooker') }));
    expect(level()).toBeNull();
    view.rerender(report({ match_type: 'friendly' }, { match: seen(ids[0]!) }));
    expect(level()).toBeNull();
    const without = (reason: 'missing_evidence' | 'not_rated') => ({
      team_a: detail().teams.team_a.map((entry) => ({
        ...entry,
        rating: { ...entry.rating, state: 'unavailable' as const, reason, after_level: null }
      })),
      team_b: detail().teams.team_b
    });
    view.rerender(report({ teams: without('missing_evidence') }, { match: seen(ids[0]!) }));
    expect(screen.getByText('Your level updates soon')).toBeTruthy();
    view.rerender(report({ teams: without('not_rated') }, { match: seen(ids[0]!) }));
    expect(screen.queryByText('Your level updates soon')).toBeNull();
  });

  it.each([
    ['MANUAL', false, 2, 'Pedro approved it'],
    ['MANUAL', false, 0, 'You approved it'],
    ['AUTO_48H', true, null, 'It confirmed itself'],
    ['ADMIN_OVERRIDE', false, 2, 'An admin confirmed it']
  ] as const)('says how a %s result was confirmed', (source, automatic, by, text) => {
    render(
      report(
        {
          confirmation: {
            ...detail().confirmation,
            source,
            automatic,
            approver: by === null ? null : { user_id: ids[by]!, display_name: 'Pedro' }
          }
        },
        { match: seen(ids[0]!) }
      )
    );
    expect(within(about()).getByText(text)).toBeTruthy();
    expect(within(about()).getByText('Tue 1 Jan, 12:00')).toBeTruthy();
  });

  it('links the League and says what it took from the result', () => {
    const league = { id: ids[3]!, name: 'Autumn', eligible: true };
    const view = render(report({ result: straight(), league }, { match: seen(ids[0]!) }));
    const leagueRow = within(about()).getByRole('link', { name: 'Autumn adds a win' });
    expect(leagueRow.getAttribute('href')).toBe(`/community/${id}/leagues/${league.id}`);
    expect(within(about()).getByText('Two sets up for you and Ana')).toBeTruthy();
    view.rerender(report({ league: { ...league, eligible: false } }));
    expect(within(about()).getByText('Does not count for the league standings')).toBeTruthy();
  });

  it.each([
    ['a player', seen(ids[1]!), true],
    ['the creator', seen('the-creator', { creatorId: 'the-creator' }), true],
    ['a community admin', seen('an-admin', { isAdmin: true }), true],
    ['another reader', seen('an-onlooker'), false],
    ['an unread match of corrections', seen(ids[1]!, { amendmentsError: true }), false]
  ])('offers %s a correction request only when allowed', (_who, match, allowed) => {
    render(report({}, { match }));
    const link = screen.queryByRole('link', { name: 'Request a correction' });
    expect(link !== null).toBe(allowed);
    expect(link?.getAttribute('href') ?? null).toBe(
      allowed ? `/matches/${id}/results/${id}/correction` : null
    );
  });

  it('points at an open correction instead of asking twice', () => {
    const open = { proposal_id: id, lifecycle: 'requested', resolution: null };
    const amendments = (entry: object) =>
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      [entry] as ReportMatch['amendments'];
    render(report({}, { match: seen(ids[0]!, { amendments: amendments(open) }) }));
    expect(screen.queryByRole('link', { name: 'Request a correction' })).toBeNull();
    expect(screen.getByRole('link', { name: 'A correction is open' })).toBeTruthy();
  });

  it('says a corrected score was corrected', () => {
    render(report({ correction: { corrected: true, version: 2 } }));
    expect(within(about()).getByText('Corrected result')).toBeTruthy();
    expect(within(about()).getByText('The score was corrected. This is version 2.')).toBeTruthy();
  });

  it('keeps everything the old page showed under closed "More details"', () => {
    render(report({ court_label: '3', league: { id, name: 'Autumn', eligible: true } }));
    const more = screen.getByRole('button', { name: 'More details' }).parentElement!;
    expect(within(more).getByRole('button', { expanded: false })).toBeTruthy();
    for (const name of ['Players', 'Before the match', 'Confirmation', 'What happened'])
      expect(within(more).getByRole('heading', { name, hidden: true })).toBeTruthy();
    // Four players each; 3.90 is also team A's level before the match.
    for (const [value, times] of [
      ['3.80', 4],
      ['3.90', 5],
      ['+0.10', 4]
    ] as const)
      expect(within(more).getAllByText(value)).toHaveLength(times);
    for (const text of [
      'All four levels were updated.',
      'Level reliabilityFrom ',
      'Chance to win before the match',
      'PlayedTue 1 Jan',
      'Club',
      'Padel Indoor · Court 3',
      'Autumn · Counts for the league standings',
      'Team A level3.90',
      'Submitted by ThiagoTue 1 Jan, 12:00',
      'Counts fromTue 1 Jan, 12:00'
    ])
      expect(more.textContent).toContain(text);
    for (const jargon of ['Expected score', 'Rating', 'Match history'])
      expect(more.textContent).not.toContain(jargon);
  });

  it.each([
    ['en', 'Court 2', 'Court 3'],
    ['pt-BR', 'Quadra 2', 'Quadra 3'],
    ['es', 'Pista 2', 'Pista 3']
  ] as const)('names the court once in %s', (language, typed, numbered) => {
    for (const [court_label, court] of [
      [typed, typed],
      ['3', numbered]
    ] as const) {
      const view = render(report({ court_label }, {}, language));
      expect(view.container.textContent).toContain(`Padel Indoor · ${court}`);
      expect(view.container.textContent).not.toMatch(/(Court|Quadra|Pista) (Court|Quadra|Pista)/);
      view.unmount();
    }
  });

  it('shares only the address and a short title', async () => {
    const shareSheet = vi.fn<Navigator['share']>().mockResolvedValue();
    render(report({}, { sharePlatform: { share: shareSheet } }));
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(shareSheet).toHaveBeenCalledWith({
      url: `${window.location.origin}/matches/${id}/groups/${id}`,
      title: 'Match report'
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('copies the link without a share sheet, and stays quiet when the sheet is closed', async () => {
    const writeText = vi.fn<Clipboard['writeText']>().mockResolvedValue();
    const view = render(report({}, { sharePlatform: { clipboard: { writeText } } }));
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByRole('status').textContent).toContain('Link copied');
    view.unmount();
    const closed = vi
      .fn<Navigator['share']>()
      .mockRejectedValue(Object.assign(new Error('closed'), { name: 'AbortError' }));
    render(report({}, { sharePlatform: { share: closed } }));
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
