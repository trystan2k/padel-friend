/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type {
  CommunityRanking,
  CommunityRankingRow
} from '../src/features/community/community-ranking';

const { navigate, invalidate, getCommunitySkillRanking } = vi.hoisted(() => ({
  navigate: vi.fn<(options: unknown) => Promise<void>>(async () => {}),
  invalidate: vi.fn<() => Promise<void>>(async () => {}),
  getCommunitySkillRanking: vi.fn<(request: unknown) => Promise<unknown>>()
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
        (search ? `?${new URLSearchParams(search)}` : '')
      }
    >
      {children}
    </a>
  ),
  useNavigate: () => navigate,
  useRouter: () => ({ invalidate })
}));
vi.mock('../src/features/community/community-ranking.functions', () => ({
  getCommunitySkillRanking
}));

import { CommunityRanking as RankingTab } from '../src/features/community/CommunityRanking';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const row = (over: Partial<CommunityRankingRow> & { player_id: string }): CommunityRankingRow => ({
  display_name: 'Player',
  position: 1,
  level: 3,
  provisional: false,
  competitive_matches: 10,
  movement: 0,
  is_self: false,
  ...over
});

const sofia = row({ player_id: 'p1', display_name: 'Sofía Torres', position: 1, level: 3.96 });
const me = row({
  player_id: 'me',
  display_name: 'Thiago',
  position: 2,
  level: 3.82,
  movement: 2,
  is_self: true
});
const ana = row({
  player_id: 'p3',
  display_name: 'Ana Martínez',
  position: 3,
  level: 3.78,
  movement: -1,
  competitive_matches: 1,
  provisional: true
});

const ranking = (over: Partial<CommunityRanking> = {}): CommunityRanking => ({
  total: 86,
  unranked: 0,
  entries: [sofia, me, ana],
  self: me,
  ahead: sofia,
  behind: ana,
  tied: null,
  next_cursor: null,
  ...over
});

const standing = (over: Record<string, unknown>) => ({
  display_name: 'Carlos',
  position: 1,
  wins: 7,
  losses: 2,
  draws: 0,
  matches: 9,
  sets_won: 14,
  sets_lost: 4,
  set_differential: 10,
  isSelf: false,
  ...over
});

const league = (detail: Record<string, unknown> = {}) => ({
  status: 'ok',
  value: {
    league_id: 'l1',
    name: 'Autumn League',
    detail: {
      participants: 12,
      self: standing({ display_name: 'Thiago', position: 2, wins: 6, draws: 1, isSelf: true }),
      ahead: standing({}),
      behind: standing({ display_name: 'Sofía', position: 3, wins: 5 }),
      tied: null,
      ...detail
    }
  }
});

type Over = {
  members?: CommunityRanking | null;
  league?: unknown;
  viewer?: unknown;
  admin?: boolean;
};

function tree(
  over: Over = {},
  kind: 'skill' | 'league' = 'skill',
  locale: 'en' | 'es' | 'pt-BR' = 'en'
) {
  const data: unknown = {
    view: 'ranking',
    status: 'ready',
    selected: { id: 'c1', name: 'Northside Padel' },
    adminCommunities: over.admin ? [{ id: 'c1' }] : [],
    asOf: '2030-06-01T08:00:00.000Z',
    ranking: {
      status: 'ok',
      value: { skill: { status: 'empty' }, league: over.league ?? { status: 'empty' } }
    },
    members: over.members === undefined ? ranking() : over.members,
    viewer: over.viewer ?? null
  };
  return (
    <I18nextProvider i18n={createI18n(locale)}>
      {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion */}
      <RankingTab data={data as ComponentProps<typeof RankingTab>['data']} kind={kind} />
    </I18nextProvider>
  );
}

const mount = (...args: Parameters<typeof tree>) => render(tree(...args));

const rows = () =>
  within(screen.getByRole('list', { name: 'Members by level' })).getAllByRole('listitem');

describe('ranking by level', () => {
  it('shows the place, the gap line and every member with its facts', () => {
    const { container } = mount();
    expect(container.textContent).toContain('#2');
    expect(screen.getByText('of 86 members')).toBeTruthy();
    expect(screen.getByText('Up 2 since the last ranking')).toBeTruthy();
    expect(screen.getByText('0.14 to catch Sofía')).toBeTruthy();
    expect(
      screen.getByText('You: 3.82. Next above you: Sofía, 3.96. Next below you: Ana, 3.78.')
    ).toBeTruthy();
    expect(rows().map((item) => item.querySelector('a')!.getAttribute('href'))).toEqual([
      '/players/p1?communityId=c1',
      '/players/me?communityId=c1',
      '/players/p3?communityId=c1'
    ]);
    expect(rows()[1]!.textContent).toContain('Thiago (you)');
    expect(rows()[2]!.textContent).toContain('1 match · Provisional');
    expect(rows()[2]!.textContent).toContain('Down 1 place');
    expect(screen.getByRole('link', { name: /Community statistics/ })).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('says "level with" for a shared place, and reads the row out as shared', () => {
    const miguel = row({ player_id: 'p9', display_name: 'Miguel Ruiz', position: 2, level: 3.82 });
    mount({ members: ranking({ tied: miguel, entries: [sofia, me] }) });
    expect(screen.getByText('Level with Miguel')).toBeTruthy();
    expect(rows()[1]!.textContent).toContain('Place 2, shared');
  });

  it('measures the gap from the player behind for first place, and never claims a zero gap', () => {
    mount({ members: ranking({ self: { ...me, position: 1 }, ahead: null }) });
    expect(screen.getByText('0.04 ahead of Ana')).toBeTruthy();
    cleanup();
    mount({ members: ranking({ ahead: { ...sofia, level: 3.821 } }) });
    expect(screen.getByText('Less than 0.01 to catch Sofía')).toBeTruthy();
  });

  it('invites players when only one member is ranked, admins only', () => {
    const alone = ranking({ total: 1, entries: [me], self: me, ahead: null, behind: null });
    const { container } = mount({ members: alone, admin: true });
    expect(screen.getByText('Only one member is ranked')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Invite players' }).getAttribute('href')).toBe(
      '/community/c1/admin/members'
    );
    expect(container.textContent).toContain('Level 3.82');
    cleanup();
    mount({ members: alone });
    expect(screen.queryByRole('link', { name: 'Invite players' })).toBeNull();
  });

  it('asks a player without a place to try again and keeps the list (frame Q65VP)', () => {
    mount({ members: ranking({ self: null, ahead: null, behind: null, entries: [sofia] }) });
    expect(screen.getByRole('heading', { name: "Your level isn't ready yet" })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(invalidate).toHaveBeenCalled();
    expect(rows()).toHaveLength(1);
  });

  it('shows a retry in place of a list that did not load (frame kMkqi)', () => {
    mount({ members: null, league: { status: 'error' } });
    expect(screen.getByRole('heading', { name: "The ranking didn't load" })).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(invalidate).toHaveBeenCalled();
  });

  it('explains the ranking in a sheet and gives focus back', async () => {
    mount();
    const link = screen.getByRole('button', { name: 'How it works' });
    link.focus();
    fireEvent.click(link);
    const sheet = await screen.findByRole('dialog', { name: 'How the ranking works' });
    expect(within(sheet).getByText('All 86 ranked members, highest level first.')).toBeTruthy();
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(4);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(link));
  });
});

describe('loading more members', () => {
  const cursor = { level: 3.78, player_id: 'p3' };
  const marta = row({ player_id: 'p4', display_name: 'Marta', position: 4, level: 3.5 });

  it('keeps the list on a failed page, then appends without doubles and moves focus', async () => {
    mount({ members: ranking({ total: 4, next_cursor: cursor }) });
    const button = screen.getByRole('button', { name: 'Show more members' });
    getCommunitySkillRanking.mockRejectedValueOnce(new Error('boom'));
    button.focus();
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole('alert').textContent).toContain('could not be loaded');
    expect(rows()).toHaveLength(3);
    // The second page repeats a player whose level changed in between.
    getCommunitySkillRanking.mockResolvedValueOnce(
      ranking({ entries: [ana, marta], self: null, ahead: null, behind: null })
    );
    await act(async () => fireEvent.click(button));
    expect(getCommunitySkillRanking).toHaveBeenLastCalledWith({
      data: { community_id: 'c1', cursor }
    });
    expect(rows()).toHaveLength(4);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show more members' })).toBeNull();
    expect(screen.getByText('Showing all 4 members')).toBeTruthy();
    expect(document.activeElement).toBe(rows()[3]!.querySelector('a'));
  });
});

describe('ranking by league', () => {
  const next = {
    event_id: 'e1',
    starts_at: '2030-06-01T19:00:00.000Z',
    timezone: 'UTC',
    venue_name: 'Padel Indoor Madrid',
    own_team: null,
    players: []
  };

  it('has one chip per view and keeps the choice in the address', () => {
    mount({ league: league() });
    const group = screen.getByRole('radiogroup', { name: 'Rank by' });
    expect(
      within(group).getByRole('radio', { name: 'By level' }).getAttribute('aria-checked')
    ).toBe('true');
    fireEvent.click(within(group).getByRole('radio', { name: 'Autumn League' }));
    expect(navigate).toHaveBeenCalledWith({
      to: '/community/$communityId/ranking',
      params: { communityId: 'c1' },
      search: { by: 'league' }
    });
  });

  it('sums up the place by wins with the table and next match, and no rows', () => {
    const { container } = mount({ league: league(), viewer: { next_match: next } }, 'league');
    expect(container.textContent).toContain('#2');
    expect(screen.getByText('of 12 players')).toBeTruthy();
    expect(screen.getByText('6 won, 2 lost, 1 drawn')).toBeTruthy();
    expect(screen.getByText('1 win')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Full standings' }).getAttribute('href')).toBe(
      '/community/c1/leagues/l1'
    );
    expect(screen.getByRole('link', { name: 'Next league match' }).getAttribute('href')).toBe(
      '/matches/e1'
    );
    expect(screen.getByText('Today, 7:00 PM · Padel Indoor Madrid')).toBeTruthy();
    expect(screen.getByText(/Most wins leads/)).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Members by level' })).toBeNull();
  });

  it.each([
    ['es', '1 ganado, 1 perdido, 1 empatado'],
    ['pt-BR', '1 vitória, 1 derrota, 1 empate'],
    ['es', '2 ganados, 0 perdidos']
  ] as const)('counts the %s record in "%s"', (locale, text) => {
    const [wins, losses, draws = 0] = text.match(/\d+/g)!.map(Number);
    const self = standing({ position: 2, wins, losses, draws, isSelf: true });
    render(tree({ league: league({ self }) }, 'league', locale));
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('says "level with" on equal wins and hides a missing next match', () => {
    mount({ league: league({ ahead: standing({ wins: 6 }) }) }, 'league');
    expect(screen.getByText('Level with Carlos')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Next league match' })).toBeNull();
  });

  it('opens the table with the first result', () => {
    const zero = standing({ position: 1, wins: 0, losses: 0, matches: 0 });
    mount({ league: league({ self: zero, ahead: null, behind: null, tied: zero }) }, 'league');
    expect(screen.getByRole('heading', { name: 'Everyone starts at zero' })).toBeTruthy();
  });

  it('falls back to the level view without an active League', () => {
    mount({}, 'league');
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByRole('list', { name: 'Members by level' })).toBeTruthy();
  });

  it('fails alone: the level view stays one chip away', () => {
    mount({ league: { status: 'error' } }, 'league');
    expect(screen.getByRole('heading', { name: "The league didn't load" })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'By level' })).toBeTruthy();
    cleanup();
    mount({ league: { status: 'error' } });
    expect(screen.getByRole('list', { name: 'Members by level' })).toBeTruthy();
  });
});

describe('languages', () => {
  it.each(['en', 'es', 'pt-BR'] as const)(
    'renders the same markup twice and no raw key in %s',
    (locale) => {
      const over = { league: league() };
      const html = renderToString(tree(over, 'skill', locale));
      expect(renderToString(tree(over, 'skill', locale)).length).toBe(html.length);
      expect(html).not.toContain('communitySurface.');
      expect(renderToString(tree(over, 'league', locale))).not.toContain('communitySurface.');
    }
  );
});
