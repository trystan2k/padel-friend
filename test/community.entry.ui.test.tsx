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
import { createI18n } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import { Route as joinRoute } from '../src/routes/_protected.community.$communityId.join';

const mocks = vi.hoisted(() => ({
  entry: vi.fn<(input: { data: { community_id: string } }) => Promise<unknown>>(),
  accept: vi.fn<(input: { data: { community_id: string } }) => Promise<unknown>>(),
  mine: vi.fn<() => Promise<unknown>>(),
  list: vi.fn<(input: { data: Record<string, unknown> }) => Promise<unknown>>(),
  join: vi.fn<(input: { data: { community_id: string } }) => Promise<unknown>>(),
  matches: vi.fn<(input: { data: Record<string, unknown> }) => Promise<unknown>>(),
  profile: vi.fn<() => Promise<unknown>>(),
  zone: vi.fn<() => Promise<string | null>>()
}));
vi.mock('../src/features/community/community-entry.functions', () => ({
  getMyCommunityEntry: mocks.entry,
  acceptMyCommunityInvitation: mocks.accept
}));
vi.mock('../src/features/community/community.functions', () => ({
  listMyCommunities: mocks.mine,
  listPublicCommunities: mocks.list,
  joinCommunity: mocks.join
}));
vi.mock('../src/features/matches/matches.functions', () => ({ listMatchEvents: mocks.matches }));
vi.mock('../src/features/player/player.functions', () => ({ getMyPlayerProfile: mocks.profile }));
vi.mock('../src/features/notifications/notification-inbox.functions', () => ({
  getMyInboxTimezone: mocks.zone
}));

const copy = en.communityEntry;
const communityId = '11111111-1111-4111-8111-111111111111';
const name = 'Padel Chamberí';
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((all, [key, value]) => all.replace(`{{${key}}}`, value), text);

const invited = {
  state: 'invited',
  name,
  visibility: 'private',
  join_policy: 'admin_approval',
  member_count: 38,
  inviter_name: 'Sofía',
  expires_at: '2030-01-08T00:00:00Z'
};
const waiting = {
  state: 'waiting',
  name,
  visibility: 'private',
  requested_at: '2030-01-01T10:02:00Z',
  via_invitation: true
};
const active = { state: 'active', name, inviter_name: 'Sofía', via_invitation: true };
const declined = { state: 'declined', name, via_invitation: false };
const unavailable = { state: 'unavailable' };

const northside = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Northside Padel',
  relation: 'member'
};
const collective = {
  id: 'a',
  name: 'Padel Collective',
  city_label: 'Madrid',
  join_policy: 'instant',
  visibility: 'public',
  member_count: 120,
  relation: 'none'
};
const match = (event_id: string, venue_name: string) => ({
  event_id,
  venue_name,
  starts_at: '2030-02-01T17:00:00Z',
  timezone: 'UTC',
  status: 'open',
  registration_open: true,
  caller_eligibility: 'member',
  caller_requires_approval: false,
  caller_badge: null,
  playing_count: 2,
  reserve_count: 0,
  accepted_count: 2,
  maximum_registrations: 4
});

async function mount(id = communityId) {
  const root = createRootRoute({ component: Outlet });
  const layout = createRoute({ getParentRoute: () => root, id: '_protected', component: Outlet });
  // The route file's own loader and screens, mounted without the signed-in layout's guard.
  /* oxlint-disable typescript/no-unsafe-type-assertion */
  const join = createRoute({
    getParentRoute: () => layout,
    path: '/community/$communityId/join',
    loader: joinRoute.options.loader,
    component: joinRoute.options.component,
    errorComponent: joinRoute.options.errorComponent,
    gcTime: joinRoute.options.gcTime
  } as never);
  /* oxlint-enable typescript/no-unsafe-type-assertion */
  const other = (path: string, text: string) =>
    createRoute({ getParentRoute: () => layout, path, component: () => <p>{text}</p> });
  const router = createRouter({
    routeTree: root.addChildren([
      layout.addChildren([
        join,
        other('/dashboard', 'Home page'),
        other('/community/find', 'Find page'),
        other('/community/$communityId', 'One community'),
        other('/matches/$eventId', 'One match')
      ])
    ]),
    history: createMemoryHistory({
      initialEntries: ['/dashboard', `/community/${id}/join`],
      initialIndex: 1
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

const heading = () => screen.getByRole('heading', { level: 1 });
const title = (text: string) => screen.findByRole('heading', { level: 1, name: text });
const accept = () => screen.getByRole('button', { name: en.notifications.accept });
const topBar = () => screen.getByRole('banner');
const comeBack = () =>
  act(async () => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  });
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.entry.mockResolvedValue(invited);
  mocks.accept.mockResolvedValue({ community_id: communityId, status: 'pending' });
  mocks.mine.mockResolvedValue([northside]);
  mocks.list.mockResolvedValue({ communities: [collective], next_offset: null });
  mocks.matches.mockResolvedValue({ items: [match('m1', 'Padel Indoor')] });
  mocks.profile.mockResolvedValue({ display_name: 'Tess Rider', display_level: 3 });
  mocks.zone.mockResolvedValue('Europe/Madrid');
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe('community invitation', () => {
  it('names the inviter and community, and what accepting leads to', async () => {
    await mount();

    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(topBar()).getByText(copy.bar)).toBeTruthy();
    expect(screen.getByText(en.communityOnboarding.private)).toBeTruthy();
    expect(screen.getByText('38 members')).toBeTruthy();
    const steps = within(screen.getByRole('region', { name: copy.ifAccept })).getAllByRole(
      'listitem'
    );
    expect(steps.map((step) => step.textContent)).toEqual([
      copy.adminLets + copy.willNotify,
      copy.opensUp + copy.onlyMembers
    ]);
    // The court is decoration: the title says everything.
    expect(screen.getByText(copy.you).closest('[aria-hidden="true"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.notNow })).toBeTruthy();
  });

  it('leaves out the admin step for an instant community, and the name without an inviter', async () => {
    mocks.entry.mockResolvedValue({ ...invited, join_policy: 'instant', inviter_name: null });
    await mount();

    await title(fill(copy.invited, { community: name }));
    expect(screen.queryByText(copy.adminLets)).toBeNull();
    expect(screen.getByText(copy.opensUp)).toBeTruthy();
    // The community takes the inviter's place on the court.
    expect(screen.getByText(name, { selector: 'span' })).toBeTruthy();
  });

  it('changes nothing on "Not now" and goes back', async () => {
    const user = userEvent.setup();
    const router = await mount();

    await user.click(await screen.findByRole('button', { name: copy.notNow }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'));
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it('accepts once while busy, then shows the wait with focus on its title', async () => {
    let answer!: (value: unknown) => void;
    mocks.accept.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    mocks.entry.mockResolvedValue(waiting);

    await user.click(accept());
    const busy = screen.getByRole('button', { name: en.notifications.accepting });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    await user.click(busy);
    await act(async () => answer({ community_id: communityId, status: 'pending' }));

    expect(mocks.accept).toHaveBeenCalledExactlyOnceWith({ data: { community_id: communityId } });
    await title(copy.waitingTitle);
    await waitFor(() => expect(document.activeElement).toBe(heading()));
    expect(screen.getAllByRole('status').map((live) => live.textContent)).toContain(
      copy.waitingTitle
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('shows the wait from the answer when the status cannot be read again', async () => {
    const user = userEvent.setup();
    await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    mocks.entry.mockRejectedValue(new TypeError('Failed to fetch'));

    await user.click(accept());

    expect(await title(copy.waitingTitle)).toBeTruthy();
  });

  it('is off while offline', async () => {
    await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));

    setOnline(false);
    act(() => void window.dispatchEvent(new Event('offline')));

    expect(screen.getByText(en.notifications.offline)).toBeTruthy();
    expect(
      accept().getAttribute('aria-disabled') ?? String(accept().hasAttribute('disabled'))
    ).toBe('true');
    await userEvent.click(accept());
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  // PJ001–PJ005, PJ007 and PJ008: the invitation can no longer be used.
  it.each([
    'INVITATION_INVALID',
    'INVITATION_EXPIRED',
    'INVITATION_USED',
    'INVITATION_REVOKED',
    'INVITATION_NOT_FOR_USER',
    'COMMUNITY_NOT_ELIGIBLE',
    'MEMBERSHIP_INACTIVE'
  ])('turns into the expired screen when accepting answers %s', async (code) => {
    mocks.accept.mockRejectedValueOnce(new Error(code));
    const user = userEvent.setup();
    await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    mocks.entry.mockResolvedValue(unavailable);

    await user.click(accept());

    await title(copy.expiredTitle);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.body.textContent).not.toContain(name);
  });

  it('reads the status again when the player is already in (PJ006)', async () => {
    mocks.accept.mockRejectedValueOnce(new Error('ALREADY_MEMBER_OR_PENDING'));
    const user = userEvent.setup();
    await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    mocks.entry.mockResolvedValue(waiting);

    await user.click(accept());

    expect(await title(copy.waitingTitle)).toBeTruthy();
  });

  it('says so when it is refused and the invitation still stands', async () => {
    mocks.accept.mockRejectedValueOnce(new Error('COMMUNITY_NOT_ELIGIBLE'));
    const user = userEvent.setup();
    await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));

    await user.click(accept());

    expect((await screen.findByRole('alert')).textContent).toBe(copy.acceptFailed);
    // The status was read again already: there is nothing to try.
    expect(screen.queryByRole('button', { name: copy.checkAgain })).toBeNull();
    expect(screen.queryByRole('button', { name: en.notifications.retry })).toBeNull();
  });

  it('shows the fresh read of the route over its cached one', async () => {
    const router = await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    mocks.entry.mockResolvedValue(waiting);

    await act(() => router.invalidate());

    await title(copy.waitingTitle);
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });

  it('does not show the cached invitation again after accepting and coming back', async () => {
    const user = userEvent.setup();
    const router = await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    mocks.entry.mockResolvedValue(waiting);
    await user.click(accept());
    await title(copy.waitingTitle);

    await act(() => router.navigate({ to: '/dashboard' }));
    await act(() =>
      router.navigate({ to: '/community/$communityId/join', params: { communityId } })
    );

    await title(copy.waitingTitle);
    expect(screen.queryByRole('button', { name: en.notifications.accept })).toBeNull();
  });

  it('shows no Accept from before while a revisit is still reading', async () => {
    const router = await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    await act(() => router.navigate({ to: '/dashboard' }));
    mocks.entry.mockReturnValue(new Promise(() => {}));

    await act(async () => {
      void router.navigate({ to: '/community/$communityId/join', params: { communityId } });
      await Promise.resolve();
    });

    expect(screen.queryByRole('button', { name: en.notifications.accept })).toBeNull();
  });

  it('keeps the answer of an accept over a read of the route made meanwhile', async () => {
    let answer!: (value: unknown) => void;
    mocks.accept.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    const router = await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    await user.click(accept());
    mocks.entry.mockResolvedValue(unavailable);

    await act(() => router.invalidate());
    expect(heading().textContent).toBe(fill(copy.invitedBy, { name: 'Sofía', community: name }));

    mocks.entry.mockResolvedValue(waiting);
    await act(async () => answer({ community_id: communityId, status: 'pending' }));
    await title(copy.waitingTitle);
  });

  it('names the inviter by first name', async () => {
    mocks.entry.mockResolvedValue({ ...invited, inviter_name: 'Sofía Martín' });
    await mount();

    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    expect(screen.getByText('Sofía', { selector: 'span' })).toBeTruthy();
    expect(screen.queryByText('Sofía Martín')).toBeNull();
  });

  it.each([
    ['a deleted inviter', { ...active, inviter_name: null }, copy.bar],
    ['a declined invitation', { ...declined, via_invitation: true }, copy.bar],
    ['a declined request', declined, copy.requestBar],
    [
      'a joined community without an invitation',
      { ...active, via_invitation: false },
      copy.requestBar
    ]
  ])('titles the bar for %s', async (_case, entry, bar) => {
    mocks.entry.mockResolvedValue(entry);
    await mount();

    await waitFor(() => expect(within(topBar()).getByText(bar)).toBeTruthy());
  });

  it('keeps an unanswered accept unconfirmed and only reads on retry', async () => {
    mocks.accept.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));

    await user.click(accept());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(copy.unconfirmed);

    mocks.entry.mockResolvedValue(waiting);
    await user.click(within(alert).getByRole('button', { name: copy.checkAgain }));

    await title(copy.waitingTitle);
    expect(mocks.accept).toHaveBeenCalledOnce();
    expect(screen.queryByText(copy.unconfirmed)).toBeNull();
  });
});

describe('waiting for approval', () => {
  it.each([
    { zone: 'Europe/Madrid', time: /, 11:02(\s?AM)?$/ },
    { zone: null, time: /, 10:02(\s?AM)? UTC$/ }
  ])('joins the day and time of the request in zone $zone', async ({ zone, time }) => {
    mocks.entry.mockResolvedValue(waiting);
    mocks.zone.mockResolvedValue(zone);
    await mount();

    await title(copy.waitingTitle);
    expect(screen.getByText(time)).toBeTruthy();
  });

  it('says in text which step is done, current and next', async () => {
    mocks.entry.mockResolvedValue(waiting);
    await mount();

    await title(copy.waitingTitle);
    expect(screen.getByText(fill(copy.waitingBody, { community: name }))).toBeTruthy();
    const list = screen.getByRole('list');
    expect(list.tagName).toBe('OL');
    const steps = within(list)
      .getAllByRole('listitem')
      .map((step) => step.textContent);
    expect(steps[0]).toContain(`${copy.accepted} ${copy.step.done}`);
    expect(steps[0]).toMatch(/11:02/);
    expect(steps[1]).toContain(`${copy.waitingAdmin} ${copy.step.current}`);
    expect(steps[2]).toContain(`${copy.opensUp} ${copy.step.next}`);
    expect(steps[2]).toContain(copy.privateUntil);
    expect(screen.getByRole('link', { name: copy.backHome }).getAttribute('href')).toBe(
      '/dashboard'
    );
  });

  it('words a request without an invitation as a request', async () => {
    mocks.entry.mockResolvedValue({ ...waiting, visibility: 'public', via_invitation: false });
    await mount();

    await title(copy.waitingTitle);
    expect(within(topBar()).getByText(copy.requestBar)).toBeTruthy();
    expect(screen.getByText(copy.sent, { exact: false })).toBeTruthy();
    expect(screen.getByText(copy.openAfter)).toBeTruthy();
    expect(screen.queryByText(copy.privateUntil)).toBeNull();
  });

  it('becomes "You’re in" when the page comes back after the approval', async () => {
    mocks.entry.mockResolvedValue(waiting);
    await mount();
    await title(copy.waitingTitle);
    mocks.entry.mockResolvedValue(active);

    await comeBack();

    await title(fill(copy.welcomeTitle, { community: name }));
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });
});

describe('you’re in', () => {
  it('offers places at the player’s level and both ways on', async () => {
    mocks.entry.mockResolvedValue(active);
    await mount();

    await title(fill(copy.welcomeTitle, { community: name }));
    expect(screen.getByText(copy.welcomeBody)).toBeTruthy();
    const places = screen.getByRole('region', { name: en.home.places.title });
    expect(
      within(places).getByRole('link', { name: 'Padel Indoor' }).getAttribute('href')
    ).toContain('/matches/m1');
    expect(places.textContent).toContain(en.home.places.moreToPlay_other.replace('{{count}}', '4'));
    expect(mocks.matches).toHaveBeenCalledExactlyOnceWith({
      data: { entry: 'available', community_id: communityId, my_level: true, limit: 20 }
    });
    expect(screen.getByRole('link', { name: `Go to ${name}` }).getAttribute('href')).toBe(
      `/community/${communityId}`
    );
    expect(
      screen
        .getByRole('link', { name: fill(copy.stay, { name: northside.name }) })
        .getAttribute('href')
    ).toBe(`/dashboard?community=${northside.id}`);
  });

  it('keeps the first two places the player can take, past the ones they cannot', async () => {
    mocks.entry.mockResolvedValue(active);
    mocks.matches.mockResolvedValue({
      items: [
        { ...match('m1', 'Approval Club'), caller_requires_approval: true },
        { ...match('m2', 'Taken Club'), caller_badge: 'playing' },
        match('m3', 'Third Club'),
        match('m4', 'Fourth Club'),
        match('m5', 'Fifth Club')
      ]
    });
    await mount();

    const places = await screen.findByRole('region', { name: en.home.places.title });
    expect(
      within(places)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual([expect.stringContaining('Third Club'), expect.stringContaining('Fourth Club')]);
  });

  it.each([
    ['no open matches', () => mocks.matches.mockResolvedValue({ items: [] }), 1],
    [
      'a failed read',
      () => mocks.matches.mockRejectedValue(new Error('MATCH_LIST_UNAVAILABLE')),
      1
    ],
    [
      'no level',
      () => mocks.profile.mockResolvedValue({ display_name: 'Tess', display_level: null }),
      0
    ]
  ])('leaves the places out with %s', async (_case, arrange, reads) => {
    mocks.entry.mockResolvedValue(active);
    arrange();
    await mount();

    await title(fill(copy.welcomeTitle, { community: name }));
    expect(screen.queryByRole('region', { name: en.home.places.title })).toBeNull();
    expect(mocks.matches).toHaveBeenCalledTimes(reads);
  });

  it('shows only "Go to" for a first community', async () => {
    mocks.entry.mockResolvedValue(active);
    mocks.mine.mockResolvedValue([{ ...northside, id: communityId, name }]);
    await mount();

    await screen.findByRole('link', { name: `Go to ${name}` });
    expect(screen.queryByRole('link', { name: /^Stay in/ })).toBeNull();
  });

  it('follows an instant accept', async () => {
    mocks.entry.mockResolvedValue({ ...invited, join_policy: 'instant' });
    mocks.accept.mockResolvedValue({ community_id: communityId, status: 'active' });
    const user = userEvent.setup();
    await mount();
    await title(fill(copy.invitedBy, { name: 'Sofía', community: name }));
    mocks.entry.mockResolvedValue(active);

    await user.click(accept());

    expect(await title(fill(copy.welcomeTitle, { community: name }))).toBeTruthy();
  });
});

describe('not approved and expired', () => {
  it('declines without a reason and joins a suggestion in place', async () => {
    mocks.entry.mockResolvedValue(declined);
    mocks.join.mockResolvedValue({ status: 'active' });
    const user = userEvent.setup();
    const router = await mount();

    await title(copy.declinedTitle);
    expect(
      screen.getByText(`${fill(copy.declinedBody, { community: name })} ${copy.othersStay}`)
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: en.communityFind.seeAll }).getAttribute('href')).toBe(
      '/community/find'
    );
    await user.click(screen.getByRole('button', { name: 'Join Padel Collective' }));
    expect(await screen.findByText(en.communityFind.joined)).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/community/${communityId}/join`);
  });

  it('leaves out the other communities and the suggestions when there are none', async () => {
    mocks.entry.mockResolvedValue(declined);
    mocks.mine.mockResolvedValue([]);
    mocks.list.mockResolvedValue({ communities: [], next_offset: null });
    await mount();

    await title(copy.declinedTitle);
    expect(screen.getByText(fill(copy.declinedBody, { community: name }))).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it.each([
    ['an unusable invitation', communityId, 1],
    ['a link that names no community', 'nothing-here', 0]
  ])('looks the same and names nothing for %s', async (_case, id, reads) => {
    mocks.entry.mockResolvedValue(unavailable);
    await mount(id);

    await title(copy.expiredTitle);
    expect(screen.getByText(copy.expiredBody)).toBeTruthy();
    expect(within(topBar()).getByText(copy.bar)).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.backHome })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Join Padel Collective' })).toBeTruthy();
    expect(mocks.entry).toHaveBeenCalledTimes(reads);
    expect(document.body.textContent).not.toContain(name);
  });

  it('shows a retry, and no status, when the status cannot be read', async () => {
    mocks.entry.mockRejectedValue(new Error('UNAVAILABLE'));
    const user = userEvent.setup();
    await mount();

    expect(await screen.findByText(copy.loadFailed)).toBeTruthy();
    mocks.entry.mockResolvedValue(waiting);
    await user.click(screen.getByRole('button', { name: en.loadError.retry }));

    await title(copy.waitingTitle);
  });
});
