/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import type { ComponentProps } from 'react';
import { I18nextProvider } from 'react-i18next';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';

// One router per test: the switch in flight is kept by router.
const mocks = vi.hoisted(() => ({
  router: {} as Record<string, unknown>,
  communityId: 'c1' as string | undefined
}));
vi.mock('../src/features/community/community.functions', () => ({
  listMyCommunities: () => Promise.reject(new Error('OPERATION_FAILED'))
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    search: _search,
    activeOptions: _activeOptions,
    children,
    ...props
  }: ComponentProps<'a'> & {
    to: string;
    params?: Record<string, string>;
    search?: unknown;
    activeOptions?: unknown;
  }) => (
    <a {...props} href={to.replace(/\$(\w+)/g, (_, key: string) => params?.[key] ?? '')}>
      {children}
    </a>
  ),
  useLocation: () => '/community/c1',
  useParams: () => ({ communityId: mocks.communityId }),
  useRouter: () => mocks.router
}));
vi.mock('../src/features/notifications/NotificationBadge', () => ({
  NotificationBadge: () => null
}));
vi.mock('../src/lib/use-route-refresh', () => ({ useRouteRefresh: () => {} }));
vi.mock('../src/features/home/HomeSections', () => ({ ActivitySection: () => null }));
vi.mock('../src/features/leagues/LeagueEntries', () => ({ LeagueEntries: () => null }));
vi.mock('../src/features/community/CommunityAdmin', () => ({ CommunityAdminEntries: () => null }));
vi.mock('../src/features/community/CommunityInbox', () => ({ CommunityInbox: () => null }));
vi.mock('../src/features/community/InvitationDiscoverability', () => ({
  InvitationDiscoverability: () => null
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
    navigate: vi.fn<(destination: unknown) => Promise<void>>(async () => {})
  };
}
let router = makeRouter();
beforeEach(() => {
  router = makeRouter();
  mocks.router = router;
  mocks.communityId = 'c1';
});

function mount(total = 3, matches?: unknown, overrides: Record<string, unknown> = {}) {
  // Only the fields the overview reads.
  const data: unknown = {
    view: 'overview',
    status: 'ready',
    selected: { id: 'c1', name: 'Northside Padel' },
    communities: [],
    adminCommunities: [],
    leagueCommunities: [],
    overview: { visibility: 'private', city_label: 'Madrid', member_count: 4 },
    adminContext: { visibility: 'private', city_label: 'Madrid' },
    joinRequests: { status: 'ok', total },
    matches: matches ?? {
      status: 'ok',
      value: {
        next: {
          event_id: 'e1',
          venue_name: 'Padel Indoor',
          starts_at: '2026-10-20T10:30:00Z',
          timezone: 'UTC',
          playing_count: 2
        },
        available: [
          {
            event_id: 'e2',
            venue_name: 'Club Norte',
            starts_at: '2026-10-21T12:00:00Z',
            timezone: 'UTC',
            playing_count: 3
          }
        ]
      }
    },
    inbox: { items: [], error: false },
    activity: { status: 'empty' },
    unread: 0,
    ...overrides
  };
  return render(
    <I18nextProvider i18n={createI18n('en')}>
      {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion */}
      <CommunitySurface data={data as CommunitySurfaceData} view="overview" />
    </I18nextProvider>
  );
}

describe('community head', () => {
  const clubs = [
    { id: 'c1', name: 'Northside Padel' },
    { id: 'c2', name: 'Southside' }
  ];

  it('has one heading, the community name, which is also the switcher', () => {
    mount(0, undefined, { communities: clubs });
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

  it('keeps the settings of an admin on the overview', () => {
    mount(0, undefined, { adminCommunities: [clubs[0]] });
    const gear = screen.getByRole('link', { name: 'Community settings' });
    expect(gear.getAttribute('href')).toBe('/community/c1/admin/settings');
    // In the app header's controls, so the title row is the same on every tab.
    expect(gear.parentElement!.previousElementSibling!.textContent).toBe('Padel Friend');
    cleanup();
    mount(0);
    expect(screen.queryByRole('link', { name: 'Community settings' })).toBeNull();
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
  const ready = (extra: Record<string, unknown> = {}) => [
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
    mount(0, undefined, { communities: clubs });
    router.preloadRoute.mockResolvedValue(ready());
    await pick();
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith({
      to: '/community/$communityId',
      params: { communityId: 'c2' }
    });
  });

  it('keeps the index address where the head is on it', async () => {
    mocks.communityId = undefined;
    mount(0, undefined, { communities: clubs });
    router.preloadRoute.mockResolvedValue(ready());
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
      ready({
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
    mount(0, undefined, { communities: clubs });
    router.preloadRoute.mockResolvedValue([{ loaderData: data }]);
    await pick();
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, hidden: true }).getAttribute('aria-label')).toBe(
      'Northside Padel'
    );
  });

  it('names the new community at once and hides the old content', async () => {
    const { container } = mount(0, undefined, { communities: clubs });
    router.preloadRoute.mockReturnValue(new Promise(() => {}));
    await pick();
    expect(screen.getByRole('heading', { level: 1 }).getAttribute('aria-label')).toBe('Southside');
    expect(
      container.querySelector('[data-community-summary]')?.closest('[aria-busy]')
    ).not.toBeNull();
  });
});

describe('community overview against frame Ex7RD', () => {
  it('pairs Create match, with a plus icon, and Invite players as equal buttons', () => {
    mount();
    const create = screen.getByRole('link', { name: 'Create match' });
    const invite = screen.getByRole('link', { name: 'Invite players' });
    expect(create.querySelector('svg')).not.toBeNull();
    expect(invite.parentElement).toBe(create.parentElement);
    // Same size and layout classes; only the variant differs.
    const shared = [...create.classList].filter((name) => invite.classList.contains(name));
    expect(shared.length).toBeGreaterThan(create.classList.length / 2);
  });

  it.each([
    [3, '!'],
    [0, 'i']
  ])('shows %i join requests as a linked notice with the %s glyph', (total, glyph) => {
    const { container } = mount(total);
    const link = container.querySelector<HTMLElement>('a[href="/community/c1/admin/requests"]')!;
    // The whole notice is the link, so its padding is part of the target.
    expect(link.querySelector('[aria-hidden="true"]')?.textContent).toBe(glyph);
  });

  it('lists upcoming matches as rows of one list with a chevron icon', () => {
    mount();
    const list = within(screen.getByRole('region', { name: /upcoming/i })).getByRole('list');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.querySelector('a svg')).not.toBeNull();
      expect(row.textContent).not.toContain('›');
    }
  });

  it('keeps the next match and flags the list when the open matches failed to load', () => {
    const next = {
      event_id: 'e1',
      venue_name: 'Padel Indoor',
      starts_at: '2026-10-20T10:30:00Z',
      timezone: 'UTC',
      playing_count: 2
    };
    mount(0, { status: 'ok', value: { next, available: null } });
    const upcoming = within(screen.getByRole('region', { name: /upcoming/i }));
    expect(upcoming.getByRole('alert')).toBeTruthy();
    expect(upcoming.getAllByRole('listitem')).toHaveLength(1);
  });

  it('keeps community administration flush with the rest of the page', () => {
    const styles = readFileSync('src/features/community/community-admin.styles.ts', 'utf8');
    expect(styles).toMatch(/adminEntries: \{[^}]*paddingBlock: 'var\(--space-10\)',\s*display/);
  });
});
