/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { createI18n, type Locale } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import type { MatchesData } from '../src/features/matches/load-matches';
import type { PastData } from '../src/features/matches/PastMatches';
import type { ResultToReview } from '../src/features/matches/match-contracts';
import type { HistoryItem } from '../src/features/statistics/statistics-history-contracts';
import { makeMatchCard } from './helpers/match-fixtures';

const mocks = vi.hoisted(() => ({
  list: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>(),
  history: vi.fn<() => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
  useNavigate: () => () => {},
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { search: {} }, isLoading: false }),
  Link: ({
    children,
    to,
    params,
    search: _search,
    activeOptions: _activeOptions,
    ...props
  }: {
    children?: ReactNode;
    to: string;
    params?: Record<string, string>;
    [key: string]: unknown;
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
vi.mock('../src/features/matches/matches.functions', () => ({ listMatchEvents: mocks.list }));
vi.mock('../src/features/statistics/statistics-history.functions', () => ({
  getStatisticsHistory: mocks.history
}));
vi.mock('../src/features/notifications/NotificationBadge', () => ({
  NotificationBadge: () => null
}));
import { MatchesPage } from '../src/features/matches/MatchesPage';

const id = '11111111-1111-4111-8111-111111111111';
const review = (n: number, over: Partial<ResultToReview> = {}): ResultToReview => ({
  event_id: id,
  group_id: `group-${n}`,
  venue_name: 'Court Central',
  timezone: 'Europe/Madrid',
  starts_at: '2026-09-22T18:00:00Z',
  sets: [
    { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
    { position: 2, team_a_games: 4, team_b_games: 6, completed: true }
  ],
  submitter_name: 'Pedro',
  deadline_at: '2026-09-27T08:30:00Z',
  ...over
});
const played: HistoryItem = {
  key: 'g:1',
  kind: 'group',
  event_id: id,
  group_number: 1,
  game_group_id: id,
  status: 'played',
  match_type: 'competitive',
  community_id: id,
  community_name: 'Club Norte',
  league_id: null,
  league_name: null,
  venue_name: 'Court Central',
  timezone: 'Europe/Madrid',
  sort_at: '2026-09-21T18:00:00Z',
  played_at: '2026-09-21T18:00:00Z',
  viewer_side: 'team_a',
  partner: { display_name: 'Ana' },
  outcome: 'win',
  classification: 'team_a',
  sets: [{ position: 1, team_a_games: 6, team_b_games: 4, completed: true }],
  sets_a: 1,
  sets_b: 0,
  games_a: 6,
  games_b: 4,
  rating_delta: 0.06
};
const organizedEvent = (n: number, over: Parameters<typeof makeMatchCard>[0] = {}) =>
  makeMatchCard({
    event_id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    venue_name: `Venue ${n}`,
    starts_at: '2026-09-18T18:00:00Z',
    timezone: 'Europe/Madrid',
    is_past: true,
    ...over
  });
const summary = (result_resolution: 'awaiting_results' | 'partially_resolved' | 'completed') => ({
  result_summary: { ...makeMatchCard().result_summary, result_resolution }
});
const history = (items: HistoryItem[]): PastData['history'] => ({
  status: 'ok',
  value: { items, next_cursor: null, statistics_revision: 1, limit: 20 }
});
const noReviews = { status: 'ok' as const, items: [], total: 0, partial: false };

type Props = {
  items?: HistoryItem[];
  past?: Partial<PastData>;
  organized?: Partial<MatchesData['list']>;
};
function view({ items = [], past = {}, organized = {} }: Props, locale: Locale = 'en') {
  const filters = { community_id: null, my_level: false, today: false, event_type: null };
  const data: MatchesData = {
    chrome: {
      communities: [],
      my_communities: [],
      community_id: null,
      unavailable: false,
      unread: 0,
      level: 3
    },
    list: {
      requested: {},
      filters,
      items: [],
      cursor: null,
      asOf: '2026-09-25T10:00:00Z',
      failed: false,
      suggestions: [],
      ...organized
    }
  };
  return (
    <I18nextProvider i18n={createI18n(locale)}>
      <MatchesPage
        entry="past"
        data={data}
        past={{
          filters: { communityId: null, leagueId: null, type: 'all', from: null, through: null },
          history: history(items),
          reviews: noReviews,
          now: '2026-09-25T10:00:00Z',
          playerId: id,
          ...past
        }}
      />
    </I18nextProvider>
  );
}
const mount = (props: Props = {}, locale?: Locale) => render(view(props, locale));

afterEach(() => {
  cleanup();
  mocks.list.mockReset();
  mocks.invalidate.mockReset();
});

describe('Past tab', () => {
  it('asks about each result from the player side and links to its review', () => {
    mount({
      past: { reviews: { status: 'ok', items: [review(1)], total: 1, partial: false } }
    });
    const section = screen.getByRole('region', { name: 'Needs your review' });
    expect(section.textContent?.replaceAll('\u2060', '')).toContain('Is 6–4, 4–6 right?');
    expect(section.textContent).toContain('Tue, Sep 22 · from Pedro · due Sun 10:30 AM');
    const action = within(section).getByRole('link', { name: /^Review result .*Court Central/ });
    expect(action.getAttribute('href')).toBe(`/matches/${id}`);
    expect(within(section).getAllByRole('link')).toHaveLength(1);
    expect(within(section).queryByRole('button')).toBeNull();
    expect(section.textContent).not.toContain('Unread');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says how many more results wait, and leaves out an unknown submitter', () => {
    mount({
      past: {
        reviews: {
          status: 'ok',
          items: [1, 2, 3].map((n) => review(n, { submitter_name: null })),
          total: 5,
          partial: false
        }
      }
    });
    const section = screen.getByRole('region', { name: 'Needs your review' });
    expect(within(section).getAllByRole('listitem')).toHaveLength(3);
    expect(section.textContent).toContain('2 more results to review');
    expect(section.textContent).not.toContain('from');
  });

  it('hides the review section when nothing waits', () => {
    mount({ items: [played] });
    expect(screen.queryByRole('region', { name: 'Needs your review' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Won with Ana' })).toBeTruthy();
  });

  const cancelled = (key: string, sort_at: string): HistoryItem => ({
    ...played,
    key,
    status: 'canceled',
    sort_at,
    played_at: null,
    sets: null,
    outcome: null,
    rating_delta: null
  });
  const upcoming = cancelled('e:future', '2026-10-02T18:00:00Z');

  it('leaves a cancelled match out until its start time', () => {
    mount({ items: [upcoming, played, cancelled('e:past', '2026-09-20T18:00:00Z')] });
    const rows = screen.getAllByRole('link', { name: /Cancelled|Won with Ana/ });
    expect(rows.map((row) => row.textContent)).toHaveLength(2);
    expect(screen.queryByRole('heading', { name: 'October' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'September' })).toBeTruthy();
  });

  it('is empty when the only history is a cancelled match still ahead', () => {
    mount({ items: [upcoming] });
    expect(screen.getByRole('heading', { name: 'No past matches yet.' })).toBeTruthy();
  });

  it('does not call a hidden page empty while more pages exist', async () => {
    mocks.history.mockResolvedValue(history([played]));
    mount({
      past: {
        history: {
          status: 'ok',
          value: { items: [upcoming], next_cursor: 'more', statistics_revision: 1, limit: 20 }
        }
      }
    });
    expect(screen.queryByRole('heading', { name: 'No past matches yet.' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('link', { name: 'Won with Ana' })).toBeTruthy();
  });

  it('keeps history, reviews and organized events when a new read gets no response', () => {
    const shown: Props = {
      items: [played],
      past: { reviews: { status: 'ok', items: [review(1)], total: 1, partial: false } },
      organized: { items: [organizedEvent(1)] }
    };
    const { rerender } = mount(shown);
    rerender(
      view({
        past: {
          history: { status: 'error', code: 'STATISTICS_UNAVAILABLE' },
          reviews: { status: 'unavailable' }
        },
        organized: { failed: true, lost: true }
      })
    );
    expect(screen.getByRole('region', { name: 'Needs your review' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Won with Ana' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Venue 1' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Showing saved results');
    expect(screen.queryByText('Some results may be missing.')).toBeNull();
  });

  it('says one thing about being offline at a time', () => {
    const connect = (value: boolean) => {
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, value });
      fireEvent(window, new Event(value ? 'online' : 'offline'));
    };
    const shown: Props = { items: [played], organized: { items: [organizedEvent(1)] } };
    const { rerender } = mount(shown);
    // The list is current: only the offline line.
    connect(false);
    expect(screen.getByText(en.matches.offline)).toBeTruthy();
    expect(screen.queryByText(en.matches.stale)).toBeNull();
    // A lost read: only the stale notice.
    rerender(view({ organized: { failed: true, lost: true } }));
    expect(screen.getByText(en.matches.stale)).toBeTruthy();
    expect(screen.queryByText(en.matches.offline)).toBeNull();
    connect(true);
    rerender(view(shown));
    expect(screen.queryByText(en.matches.stale)).toBeNull();
    expect(screen.queryByText(en.matches.offline)).toBeNull();
  });

  it('puts the offline line above the lists, as the other two tabs do', () => {
    mount({ items: [played], organized: { items: [organizedEvent(1)] } });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
    fireEvent(window, new Event('offline'));
    const offline = screen.getByText(en.matches.offline);
    for (const below of [
      screen.getByRole('link', { name: 'Won with Ana' }),
      screen.getByRole('link', { name: 'Venue 1' })
    ])
      expect(
        offline.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true });
  });

  it('keeps history and organized events when the review read fails', () => {
    mount({
      items: [played],
      past: { reviews: { status: 'unavailable' } },
      organized: { items: [organizedEvent(1)] }
    });
    expect(screen.getByRole('status').textContent).toContain('Some results may be missing.');
    expect(screen.getByRole('link', { name: 'Won with Ana' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Venue 1' })).toBeTruthy();
  });

  it('keeps reviews and organized events when history fails', () => {
    mount({
      past: {
        history: { status: 'error', code: 'STATISTICS_UNAVAILABLE' },
        reviews: { status: 'ok', items: [review(1)], total: 1, partial: false }
      },
      organized: { items: [organizedEvent(1)] }
    });
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
    expect(screen.getByRole('region', { name: 'Needs your review' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Venue 1' })).toBeTruthy();
  });

  it('gives the organized read its own notice and retry', async () => {
    mount({ items: [played], organized: { failed: true } });
    expect(screen.getByRole('alert').textContent).toContain(
      'Could not load the matches you organized.'
    );
    expect(screen.getByRole('link', { name: 'Won with Ana' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Organized by you' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mocks.invalidate).toHaveBeenCalledOnce();
  });

  it('lists organized events with their state and pages them on their own', async () => {
    mocks.list.mockResolvedValue({
      items: [organizedEvent(5)],
      next_cursor: null,
      as_of: '2026-09-25T10:00:00Z'
    });
    mount({
      organized: {
        cursor: 'next',
        items: [
          organizedEvent(1, summary('awaiting_results')),
          organizedEvent(2, summary('partially_resolved')),
          organizedEvent(3, summary('completed')),
          organizedEvent(4, { status: 'cancelled', starts_at: '2025-09-18T18:00:00Z' })
        ]
      }
    });
    const section = screen.getByRole('region', { name: 'Organized by you' });
    expect(within(section).getAllByRole('listitem')).toHaveLength(4);
    for (const text of [
      'Fri, Sep 18 · result missing',
      'Fri, Sep 18 · partly resolved',
      'Fri, Sep 18 · completed',
      'Thu, Sep 18, 2025 · cancelled'
    ])
      expect(section.textContent).toContain(text);
    await userEvent.click(
      screen.getByRole('button', { name: 'Load more of the matches you organized' })
    );
    expect(await screen.findByRole('link', { name: 'Venue 5' })).toBeTruthy();
    expect(mocks.list).toHaveBeenCalledWith({
      data: {
        entry: 'organized_past',
        cursor: 'next',
        limit: 20,
        as_of: '2026-09-25T10:00:00Z'
      }
    });
  });

  it.each([
    ['en', 'No past matches yet.', 'Find a match'],
    ['pt-BR', 'Nenhuma partida anterior ainda.', 'Encontrar partida'],
    ['es', 'Aún no hay partidos anteriores.', 'Buscar partido']
  ] as const)('shows the empty state with one action in %s', (locale, title, action) => {
    mount({}, locale);
    const empty = screen.getByRole('heading', { name: title }).parentElement!;
    expect(within(empty).getByRole('link', { name: action }).getAttribute('href')).toBe('/matches');
  });

  it.each<[string, Props]>([
    [
      'the history read failed',
      { past: { history: { status: 'error', code: 'STATISTICS_UNAVAILABLE' } } }
    ],
    ['the review read failed', { past: { reviews: { status: 'unavailable' } } }],
    ['the organized read failed', { organized: { failed: true } }],
    ['an organized event exists', { organized: { items: [organizedEvent(1)] } }]
  ])('shows no empty state when %s', (_case, props) => {
    mount(props);
    expect(screen.queryByRole('heading', { name: 'No past matches yet.' })).toBeNull();
  });

  it.each(['en', 'pt-BR', 'es'] as const)('hydrates without a mismatch in %s', async (locale) => {
    const tree = view(
      {
        items: [played],
        past: { reviews: { status: 'ok', items: [review(1)], total: 1, partial: false } },
        organized: { items: [organizedEvent(1)] }
      },
      locale
    );
    const container = document.createElement('div');
    container.innerHTML = renderToString(tree);
    document.body.append(container);
    const errors: unknown[] = [];
    const root = await act(async () =>
      hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) })
    );
    expect(errors).toEqual([]);
    act(() => root.unmount());
    container.remove();
  });
});
