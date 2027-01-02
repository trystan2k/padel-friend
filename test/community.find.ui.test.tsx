/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommunitySuggestions } from '../src/features/community/CommunitySuggestions';
import { FindCommunityPage } from '../src/features/community/FindCommunityPage';
import type { DiscoveredCommunity } from '../src/features/community/community.validators';
import { createI18n } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import { Route as findRoute } from '../src/routes/_protected.community.find';

const mocks = vi.hoisted(() => ({
  list: vi.fn<(input: { data: Record<string, unknown> }) => Promise<unknown>>(),
  mine: vi.fn<() => Promise<unknown>>(),
  join: vi.fn<(input: { data: { community_id: string } }) => Promise<unknown>>(),
  create: vi.fn<() => Promise<unknown>>(),
  entry: vi.fn<() => Promise<unknown>>()
}));
vi.mock('../src/features/community/community.functions', () => ({
  listPublicCommunities: mocks.list,
  listMyCommunities: mocks.mine,
  joinCommunity: mocks.join,
  createCommunity: mocks.create
}));
vi.mock('../src/features/community/community-entry.functions', () => ({
  getMyCommunityEntry: mocks.entry
}));

const community = (
  id: string,
  name: string,
  extra: Partial<DiscoveredCommunity> = {}
): DiscoveredCommunity => ({
  id,
  name,
  city_label: 'Madrid',
  description: null,
  logo_path: null,
  visibility: 'public',
  join_policy: 'instant',
  member_count: 310,
  created_at: '2030-01-01T00:00:00Z',
  updated_at: '2030-01-01T00:00:00Z',
  relation: 'none',
  ...extra
});
const collective = community('a', 'Padel Collective', { member_count: 120 });
const raqueta = community('b', 'Raqueta Madrid');
const norte = community('c', 'Club Norte', { join_policy: 'admin_approval', member_count: 42 });
const invitation = {
  id: 'i',
  name: 'Padel Chamberí',
  relation: 'invited',
  inviter_name: 'Sofía Martín',
  since: '2030-01-01T00:00:00Z',
  expires_at: '2030-01-08T00:00:00Z'
};

const page = (communities: DiscoveredCommunity[], next_offset: number | null = null) => ({
  communities,
  next_offset
});

function held<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function mount(start = '/community/find', history?: string[]) {
  const root = createRootRoute({ component: Outlet });
  const layout = createRoute({ getParentRoute: () => root, id: '_protected', component: Outlet });
  // The route file's own checks and loader, mounted without the signed-in layout's guard.
  /* oxlint-disable typescript/no-unsafe-type-assertion */
  const find = createRoute({
    getParentRoute: () => layout,
    path: '/community/find',
    validateSearch: findRoute.options.validateSearch,
    loaderDeps: findRoute.options.loaderDeps,
    loader: findRoute.options.loader,
    component: () => (
      <FindCommunityPage search={find.useSearch() as never} data={find.useLoaderData() as never} />
    )
  } as never);
  /* oxlint-enable typescript/no-unsafe-type-assertion */
  const other = (path: string, text: string) =>
    createRoute({ getParentRoute: () => layout, path, component: () => <p>{text}</p> });
  const router = createRouter({
    routeTree: root.addChildren([
      layout.addChildren([
        find,
        other('/dashboard', 'Home page'),
        other('/community', 'Community page'),
        other('/community/$communityId', 'One community'),
        other('/community/$communityId/join', 'Invitation page')
      ])
    ]),
    history: createMemoryHistory({
      initialEntries: history ?? [start],
      initialIndex: (history?.length ?? 1) - 1
    })
  });
  render(
    <I18nextProvider i18n={createI18n('en')}>
      {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion */}
      <RouterProvider router={router as never} />
    </I18nextProvider>
  );
  await screen.findByRole('main');
  return router;
}

const searchField = () => screen.getByRole('searchbox', { name: 'Search community' });
const card = (name: string) => screen.getByRole('group', { name });
const joinButton = (name: string) => screen.queryByRole('button', { name: `Join ${name}` });
const requestButton = (name: string) =>
  screen.queryByRole('button', { name: `Request to join ${name}` });
const names = () =>
  screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.list.mockResolvedValue(page([collective, raqueta, norte]));
  mocks.mine.mockResolvedValue([invitation]);
});
afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('find a community', () => {
  it('lists open invitations above the public communities, without a stepper', async () => {
    await mount();
    expect(screen.getByRole('heading', { level: 1, name: 'Find a community' })).toBeTruthy();
    expect(screen.queryByText(/Step 3 of 3/)).toBeNull();
    const row = screen.getByRole('link', { name: 'Padel Chamberí' });
    expect(row.getAttribute('href')).toBe('/community/i/join');
    expect(within(row).getByText('Sofía invited you')).toBeTruthy();
    expect(within(row).getByText('Invited')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Public communities' })).toBeTruthy();
    expect(names()).toEqual(['Padel Collective', 'Raqueta Madrid', 'Club Norte']);
    expect(joinButton('Raqueta Madrid')?.textContent).toBe('Join');
    expect(requestButton('Club Norte')?.textContent).toBe('Request');
  });

  it('searches with replaced history, hides an invitation that does not match and counts results', async () => {
    const user = userEvent.setup();
    const router = await mount('/community/find', ['/dashboard', '/community/find']);
    mocks.list.mockResolvedValue(page([raqueta]));
    await user.type(searchField(), 'raq');
    expect(screen.queryByRole('link', { name: 'Padel Chamberí' })).toBeNull();
    await waitFor(() => expect(router.state.location.search).toEqual({ q: 'raq' }));
    await screen.findByText('1 community loaded');
    expect(mocks.list).toHaveBeenLastCalledWith({
      data: { search: 'raq', limit: 20, offset: 0 }
    });
    expect(router.history.length).toBe(2);
    await user.clear(searchField());
    await user.type(searchField(), 'chamberi');
    expect(screen.getByRole('link', { name: 'Padel Chamberí' })).toBeTruthy();
  });

  it('keeps search and one filter together, in the address and in "Load more"', async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValue(page([norte], 20));
    const router = await mount('/community/find?q=club&join=approval&other=1');
    expect(mocks.list).toHaveBeenLastCalledWith({
      data: { search: 'club', join_policy: 'admin_approval', limit: 20, offset: 0 }
    });
    expect(screen.getByRole('radio', { name: 'By request' }).getAttribute('aria-checked')).toBe(
      'true'
    );
    mocks.list.mockResolvedValue(page([community('d', 'Club Sur')]));
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(names()).toEqual(['Club Norte', 'Club Sur']));
    expect(mocks.list).toHaveBeenLastCalledWith({
      data: { search: 'club', join_policy: 'admin_approval', limit: 20, offset: 20 }
    });
    await screen.findByText('2 communities loaded');
    await user.click(screen.getByRole('radio', { name: 'Join right away' }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: 'club', join: 'instant' })
    );
    expect(router.history.length).toBe(1);
    expect(searchField()).toHaveProperty('value', 'club');
  });

  it('keeps a filter chosen while the search delay and a slow read are running', async () => {
    const user = userEvent.setup();
    const router = await mount();
    const slow = held<unknown>();
    mocks.list.mockReturnValue(slow.promise);
    await user.type(searchField(), 'club');
    await user.click(screen.getByRole('radio', { name: 'By request' }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    await user.type(searchField(), ' norte');
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(router.state.location.search).toEqual({ q: 'club norte', join: 'approval' });
    await act(async () => slow.resolve(page([norte])));
    await waitFor(() => expect(names()).toEqual(['Club Norte']));
  });

  it('ignores an unknown filter', async () => {
    await mount('/community/find?join=secret');
    expect(mocks.list).toHaveBeenLastCalledWith({ data: { limit: 20, offset: 0 } });
    expect(screen.getByRole('radio', { name: 'All' }).getAttribute('aria-checked')).toBe('true');
  });

  it('joins in place, announces it, keeps focus and switches only from the button', async () => {
    const user = userEvent.setup();
    const answer = held<unknown>();
    mocks.join.mockReturnValueOnce(answer.promise);
    const router = await mount();
    await user.click(joinButton('Raqueta Madrid')!);
    const busy = screen.getByRole('button', { name: 'Joining Raqueta Madrid…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(busy);
    // Only the tapped card is busy.
    expect(joinButton('Padel Collective')?.getAttribute('aria-disabled')).not.toBe('true');
    expect(joinButton('Padel Collective')?.hasAttribute('disabled')).toBe(false);
    await act(async () => answer.resolve({ status: 'active' }));
    expect(within(card('Raqueta Madrid')).getByText('Joined')).toBeTruthy();
    expect(within(card('Raqueta Madrid')).queryByRole('button')).toBeNull();
    expect(within(card('Raqueta Madrid')).getByText('311 members')).toBeTruthy();
    expect(document.activeElement).toBe(card('Raqueta Madrid'));
    expect(screen.getByText('You joined Raqueta Madrid.')).toBeTruthy();
    expect(names()).toEqual(['Padel Collective', 'Raqueta Madrid', 'Club Norte']);
    expect(screen.getByText("You're in. You can switch back at any time.")).toBeTruthy();
    expect(router.state.location.pathname).toBe('/community/find');

    // A re-read leaves the joined community out; its card stays where it was.
    mocks.list.mockResolvedValue(page([collective, norte]));
    await act(() => router.invalidate());
    expect(names()).toEqual(['Padel Collective', 'Raqueta Madrid', 'Club Norte']);

    mocks.join.mockResolvedValueOnce({ status: 'active' });
    await user.click(joinButton('Padel Collective')!);
    const go = await screen.findByRole('link', { name: 'Go to Padel Collective' });
    await user.click(go);
    await waitFor(() => expect(router.state.location.pathname).toBe('/community/a'));
  });

  it('changes only the card after a request, and shows an earlier request as requested', async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValue(
      page([norte, community('e', 'Asked Club', { relation: 'requested' })])
    );
    mocks.join.mockResolvedValue({ status: 'pending' });
    await mount();
    expect(within(card('Asked Club')).getByText('Requested')).toBeTruthy();
    expect(within(card('Asked Club')).queryByRole('button')).toBeNull();
    await user.click(requestButton('Club Norte')!);
    expect(within(card('Club Norte')).getByText('Requested')).toBeTruthy();
    expect(within(card('Club Norte')).getByText('42 members')).toBeTruthy();
    expect(document.activeElement).toBe(card('Club Norte'));
    expect(screen.getByText('Your request to join Club Norte was sent.')).toBeTruthy();
    expect(screen.queryByText(/You're in/)).toBeNull();
  });

  it.each([
    ['active', 'Joined'],
    ['waiting', 'Requested']
  ])('shows the real state when the player is already %s', async (state, pill) => {
    mocks.join.mockRejectedValue(new Error('ALREADY_MEMBER_OR_PENDING'));
    mocks.entry.mockResolvedValue({ state });
    await mount();
    await userEvent.click(joinButton('Raqueta Madrid')!);
    expect(await within(card('Raqueta Madrid')).findByText(pill)).toBeTruthy();
    expect(within(card('Raqueta Madrid')).getByText('310 members')).toBeTruthy();
    expect(joinButton('Raqueta Madrid')).toBeNull();
  });

  it.each([
    ['COMMUNITY_NOT_ELIGIBLE', 'This community no longer takes new members here'],
    ['MEMBERSHIP_INACTIVE', 'Ask an admin of this community to let you back in']
  ])('removes the button after %s and keeps focus on the card', async (code, copy) => {
    mocks.join.mockRejectedValue(new Error(code));
    await mount();
    await userEvent.click(joinButton('Raqueta Madrid')!);
    expect(await within(card('Raqueta Madrid')).findByText(copy)).toBeTruthy();
    expect(joinButton('Raqueta Madrid')).toBeNull();
    expect(document.activeElement).toBe(card('Raqueta Madrid'));
  });

  it('keeps the button after an unknown failure or offline', async () => {
    const user = userEvent.setup();
    mocks.join.mockRejectedValueOnce(new Error('unavailable'));
    await mount();
    await user.click(joinButton('Raqueta Madrid')!);
    expect(
      await screen.findByText('Could not confirm your request. Please try again.')
    ).toBeTruthy();
    expect(document.activeElement).toBe(joinButton('Raqueta Madrid'));
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    await user.click(joinButton('Raqueta Madrid')!);
    expect(screen.getByText(/Offline. Nothing sent/)).toBeTruthy();
    expect(mocks.join).toHaveBeenCalledOnce();
    expect(joinButton('Raqueta Madrid')?.hasAttribute('disabled')).toBe(false);
  });

  it('announces a join that failed as an alert', async () => {
    mocks.join.mockRejectedValue(new Error('unavailable'));
    await mount();
    await userEvent.click(joinButton('Raqueta Madrid')!);

    expect((await within(card('Raqueta Madrid')).findByRole('alert')).textContent).toBe(
      'Could not confirm your request. Please try again.'
    );
  });

  it('says it is searching beside the heading, so the results do not move', async () => {
    const router = await mount();
    const answer = held<unknown>();
    mocks.list.mockReturnValue(answer.promise);
    const heading = screen.getByRole('heading', { level: 2, name: 'Public communities' });
    const region = heading.parentElement!.parentElement!;
    const before = region.previousElementSibling;

    // The results stay on screen while the route is read again.
    await act(async () => void router.invalidate());

    expect(region.getAttribute('aria-busy')).toBe('true');
    expect(
      within(heading.parentElement!).getByText(en.communityOnboarding.searchLoading)
    ).toBeTruthy();
    // Nothing is put above the results.
    expect(region.previousElementSibling).toBe(before);
    await act(async () => answer.resolve(page([raqueta])));
  });

  it('offers to clear an unmatched search or to start a community with that name', async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValue(page([]));
    const router = await mount('/community/find?q=Los+Martes');
    expect(screen.getByRole('heading', { name: 'No “Los Martes” here' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Public communities' })).toBeNull();
    const empty = screen.getByRole('heading', { name: 'No “Los Martes” here' }).parentElement!;
    await user.click(within(empty).getByRole('button', { name: 'Clear search' }));
    expect(searchField()).toHaveProperty('value', '');
    expect(document.activeElement).toBe(searchField());
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    await user.type(searchField(), 'Los Martes');
    await user.click(await screen.findByRole('button', { name: 'Start one' }));
    const name = await screen.findByRole('textbox', { name: 'Name' });
    expect(name).toHaveProperty('value', 'Los Martes');
    expect(screen.queryByText(/Step 3 of 3/)).toBeNull();
  });

  it('names the filter that left the list empty and offers them all', async () => {
    mocks.list.mockResolvedValue(page([]));
    mocks.mine.mockResolvedValue([]);
    const router = await mount('/community/find?join=instant');
    expect(screen.getByRole('heading', { name: 'Nothing under “Join right away”' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(await screen.findByRole('heading', { name: 'No public communities yet.' })).toBeTruthy();
  });

  it('shows a failed read with a retry, never as no matches', async () => {
    mocks.list.mockRejectedValueOnce(new Error('unavailable'));
    mocks.mine.mockRejectedValue(new Error('unavailable'));
    await mount('/community/find?q=raq');
    expect(screen.getByRole('heading', { name: 'Could not load communities.' })).toBeTruthy();
    expect(screen.queryByText(/here$/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(names()).toContain('Raqueta Madrid'));
  });

  it('opens the new community after saving', async () => {
    const user = userEvent.setup();
    mocks.create.mockResolvedValue({ id: 'new' });
    const router = await mount('/community/find?view=create');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Northside');
    await user.click(screen.getByRole('button', { name: 'Create community' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/community/new'));
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('returns from creation and from the list to where the player was', async () => {
    const user = userEvent.setup();
    const router = await mount('/dashboard', ['/dashboard', '/community/find?view=create']);
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'));
  });

  it('leads Back to Community when the page was opened directly', async () => {
    const router = await mount();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/community'));
  });
});

describe('community suggestions', () => {
  it('offers two communities to join right away and the way to all', async () => {
    mocks.join.mockResolvedValue({ status: 'active' });
    const root = createRootRoute({
      component: () => (
        <CommunitySuggestions
          communities={[norte, collective, raqueta, community('f', 'Third Club')]}
        />
      )
    });
    const router = createRouter({
      routeTree: root,
      history: createMemoryHistory({ initialEntries: ['/'] })
    });
    render(
      <I18nextProvider i18n={createI18n('en')}>
        {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion */}
        <RouterProvider router={router as never} />
      </I18nextProvider>
    );
    expect(
      await screen.findByRole('heading', { level: 2, name: 'You can join these now' })
    ).toBeTruthy();
    expect(names()).toEqual(['Padel Collective', 'Raqueta Madrid']);
    expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe(
      '/community/find'
    );
    await userEvent.click(joinButton('Raqueta Madrid')!);
    expect(within(card('Raqueta Madrid')).getByText('Joined')).toBeTruthy();
  });
});
