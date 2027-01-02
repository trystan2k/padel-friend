/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n, type Locale } from '../src/i18n/config';
import type { MyCommunity } from '../src/features/community/my-communities';

const mocks = vi.hoisted(() => ({
  list: vi.fn<() => Promise<unknown>>()
}));
vi.mock('../src/features/community/community.functions', () => ({
  listMyCommunities: mocks.list
}));

import {
  CommunitySwitcherSheet,
  CommunitySwitchStatus,
  SwitchingContent
} from '../src/features/community/CommunitySwitcherSheet';
import {
  useCommunitySwitch,
  type SwitchVerdict
} from '../src/features/community/use-community-switch';

type Data = { community: string | null; verdict: SwitchVerdict };

const member = (
  id: string,
  name: string,
  extra: Partial<Extract<MyCommunity, { relation: 'member' }>> = {}
): MyCommunity => ({
  id,
  name,
  relation: 'member',
  role: 'member',
  member_count: 24,
  pending_count: null,
  ...extra
});
const alpha = member('a', 'Alpha Club', { member_count: 248 });
const beta = member('b', 'Beta Club', { role: 'admin', pending_count: 3 });
const gamma = member('c', 'Gamma Club', { role: 'admin', pending_count: 0, member_count: 1 });
const invitation: MyCommunity = {
  id: 'i',
  name: 'Invite Club',
  relation: 'invited',
  inviter_name: 'Sofía Martín',
  since: '2030-01-01T00:00:00Z',
  expires_at: '2030-01-08T00:00:00Z'
};
const request: MyCommunity = {
  id: 'r',
  name: 'Request Club',
  relation: 'requested',
  since: '2030-01-01T00:00:00Z',
  days_ago: 0
};

let online = true;
/** The reply for one community's page; a test may hold it back or fail it. */
let answers: Record<string, () => Promise<SwitchVerdict> | SwitchVerdict>;
const meLoader = vi.fn<() => null>(() => null);
const loader = vi.fn<(id: string | null) => Promise<Data>>();

function held() {
  let resolve!: (verdict: SwitchVerdict) => void;
  const promise = new Promise<SwitchVerdict>((done) => {
    resolve = done;
  });
  return { answer: () => promise, resolve };
}

type Options = {
  communities?: MyCommunity[];
  /** What the loader data carries; null stands for a failed read. */
  loaded?: MyCommunity[] | null;
  allowAll?: boolean;
  start?: string;
  locale?: Locale;
};

async function mount({
  communities = [gamma, beta, alpha],
  loaded = communities,
  allowAll = false,
  start = '/dashboard?community=a',
  locale = 'en'
}: Options = {}) {
  const root = createRootRoute({
    component: () => (
      <>
        <CommunitySwitchStatus />
        <Outlet />
      </>
    )
  });
  const names = communities
    .filter((community) => community.relation === 'member')
    .map(({ id, name }) => ({ id, name }));
  function Page() {
    const { community, verdict } = dashboard.useLoaderData();
    const switching = useCommunitySwitch().pending !== null;
    return (
      <>
        <CommunitySwitcherSheet
          communities={names}
          myCommunities={loaded}
          selectedId={community}
          allowAll={allowAll}
          destination={(id) => ({ to: '/dashboard', search: { community: id ?? undefined } })}
          read={(data: Data) => data.verdict}
        />
        <SwitchingContent switching={switching}>
          <p>
            Matches of {community ?? 'all'} ({String(verdict)})
          </p>
        </SwitchingContent>
      </>
    );
  }
  const dashboard = createRoute({
    getParentRoute: () => root,
    path: '/dashboard',
    validateSearch: (search: Record<string, unknown>): { community?: string } =>
      typeof search.community === 'string' ? { community: search.community } : {},
    loaderDeps: ({ search }) => ({ community: search.community }),
    loader: ({ deps }) => loader(deps.community ?? null),
    component: Page
  });
  const me = createRoute({
    getParentRoute: () => root,
    path: '/me',
    loader: () => meLoader(),
    staleTime: Number.POSITIVE_INFINITY,
    component: () => <h1>Me</h1>
  });
  const router = createRouter({
    routeTree: root.addChildren([dashboard, me]),
    history: createMemoryHistory({ initialEntries: [start] }),
    defaultPendingMs: 60_000
  });
  render(
    <I18nextProvider i18n={createI18n(locale)}>
      {/* Not the app's registered route tree. */}
      {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion */}
      <RouterProvider router={router as never} />
    </I18nextProvider>
  );
  await screen.findByText(/^Matches of/);
  return router;
}

const trigger = () => screen.getByRole('button', { name: /, switch community$/ });
const sheet = () => screen.findByRole('dialog', { name: 'Your communities' });
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const rowNames = (within_: HTMLElement) =>
  within(within_)
    .getAllByRole('list')
    .flatMap((list) =>
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('[id]')?.textContent)
    );

async function pick(name: string) {
  const user = userEvent.setup();
  await user.click(trigger());
  await user.click(within(await sheet()).getByRole('button', { name }));
}

/** With no community on screen the trigger only says what it does. */
async function pickWithoutCurrent(name: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Switch community' }));
  await user.click(within(await sheet()).getByRole('button', { name }));
}

beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  window.scrollTo = () => {};
  answers = {};
  meLoader.mockClear();
  loader.mockReset();
  loader.mockImplementation(async (id) => ({
    community: id,
    verdict: await (answers[id ?? 'all']?.() ?? 'ok')
  }));
  mocks.list.mockReset();
  mocks.list.mockImplementation(async () => [gamma, beta, alpha]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the switcher sheet', () => {
  it('names the current community and the action on a button that opens a dialog', async () => {
    await mount();
    expect(trigger().getAttribute('aria-label')).toBe('Alpha Club, switch community');
    expect(trigger().getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger().textContent).toContain('Alpha Club');
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('lists the current community first, then by name, with notes and work waiting', async () => {
    const loaded = [gamma, beta, alpha, request, invitation];
    mocks.list.mockResolvedValue(loaded);
    await mount({ communities: loaded });
    await userEvent.click(trigger());
    const dialog = await sheet();
    expect(mocks.list).toHaveBeenCalledOnce();
    expect(rowNames(dialog)).toEqual([
      'Alpha Club',
      'Beta Club',
      'Gamma Club',
      'Invite Club',
      'Request Club',
      'Find a community',
      'Start a community'
    ]);
    const row = (name: string) => within(dialog).getByRole('button', { name });
    expect(row('Alpha Club').getAttribute('aria-current')).toBe('true');
    expect(row('Alpha Club').textContent).toContain('248 members');
    expect(row('Beta Club').textContent).toContain('24 members · Admin');
    expect(row('Beta Club').textContent).toContain('3 to review');
    expect(row('Gamma Club').textContent).toContain('1 member · Admin');
    expect(dialog.textContent).not.toContain('0 to review');
    expect(within(dialog).getByRole('heading', { level: 3, name: 'Not in yet' })).toBeTruthy();
    expect(dialog.textContent).toContain('Matches, rankings and leagues follow your pick.');
  });

  it('opens the page of an invitation or a request, and never switches to it', async () => {
    const loaded = [alpha, invitation, request, { ...invitation, id: 'n', inviter_name: null }];
    mocks.list.mockResolvedValue(loaded);
    await mount({ communities: loaded });
    await userEvent.click(trigger());
    const dialog = await sheet();
    const invited = within(dialog).getAllByRole('link', { name: 'Invite Club' });
    // The first name only.
    expect(invited[0]!.textContent).not.toContain('Martín');
    expect(invited[0]!.getAttribute('href')).toBe('/community/i/join');
    expect(invited[0]!.textContent).toContain('Sofía invited you');
    expect(invited[0]!.textContent).toContain('Invited');
    expect(invited[1]!.textContent).toContain("You're invited");
    const requested = within(dialog).getByRole('link', { name: 'Request Club' });
    expect(requested.getAttribute('href')).toBe('/community/r/join');
    expect(requested.textContent).toContain('Asked today');
    expect(requested.textContent).toContain('Requested');
    expect(
      within(dialog).getByRole('link', { name: 'Find a community' }).getAttribute('href')
    ).toBe('/community/find');
    expect(
      within(dialog).getByRole('link', { name: 'Start a community' }).getAttribute('href')
    ).toBe('/community/find?view=create');
    expect(loader).toHaveBeenCalledOnce();
  });

  it('shows the names only when the fresh read fails', async () => {
    mocks.list.mockRejectedValue(new Error('OPERATION_FAILED'));
    const loaded = [beta, alpha, invitation];
    await mount({ communities: loaded });
    await userEvent.click(trigger());
    const dialog = await sheet();
    await waitFor(() => expect(dialog.textContent).not.toContain('members'));
    expect(dialog.textContent).not.toContain('to review');
    expect(dialog.textContent).not.toContain('Not in yet');
    expect(within(dialog).getByRole('button', { name: 'Beta Club' })).toBeTruthy();
  });

  it('shows with one community, and not without a membership', async () => {
    await mount({ communities: [alpha] });
    expect(trigger()).toBeTruthy();
    cleanup();
    await mount({ communities: [invitation], start: '/dashboard' });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers all communities first, only where asked', async () => {
    await mount({ allowAll: true, start: '/dashboard' });
    expect(trigger().getAttribute('aria-label')).toBe('All communities, switch community');
    await userEvent.click(trigger());
    const dialog = await sheet();
    expect(rowNames(dialog)[0]).toBe('All communities');
    const all = within(dialog).getByRole('button', { name: 'All communities' });
    expect(all.getAttribute('aria-current')).toBe('true');
    expect(all.querySelector('svg')).not.toBeNull();
  });

  it('only closes when the current community is tapped', async () => {
    const router = await mount();
    await pick('Alpha Club');
    await closed();
    expect(loader).toHaveBeenCalledOnce();
    expect(router.state.location.search).toEqual({ community: 'a' });
  });

  it('works by keyboard and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    await mount();
    trigger().focus();
    await user.keyboard('{Enter}');
    await sheet();
    await user.keyboard('{Escape}');
    await closed();
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
    await user.keyboard('{Enter}');
    const row = within(await sheet()).getByRole('button', { name: 'Beta Club' });
    row.focus();
    await user.keyboard('{Enter}');
    await screen.findByText('Matches of b (ok)');
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });
});

describe('switching', () => {
  it('keeps the address and hides the old data until the new data is there', async () => {
    const reply = held();
    answers.b = reply.answer;
    const router = await mount();
    await pick('Beta Club');
    await closed();
    expect(trigger().getAttribute('aria-label')).toBe('Beta Club, switch community');
    expect(router.state.location.search).toEqual({ community: 'a' });
    // The old community's section keeps its place, hidden from everyone.
    const section = screen.getByText('Matches of a (ok)').parentElement!;
    expect(section.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText('Now showing Beta Club')).toBeNull();

    await act(async () => reply.resolve('ok'));
    await screen.findByText('Matches of b (ok)');
    expect(router.state.location.search).toEqual({ community: 'b' });
    expect(screen.getByText('Now showing Beta Club')).toBeTruthy();
    // The navigation reused the preloaded data: one read for the switch.
    expect(loader.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
  });

  it('adds a history entry, so Back returns to the community before', async () => {
    const router = await mount();
    await pick('Beta Club');
    await screen.findByText('Matches of b (ok)');
    await act(async () => router.history.back());
    await screen.findByText('Matches of a (ok)');
    expect(trigger().getAttribute('aria-label')).toBe('Alpha Club, switch community');
  });

  it('reads again after an earlier visit instead of reusing it', async () => {
    const router = await mount();
    await pick('Beta Club');
    await screen.findByText('Matches of b (ok)');
    await act(async () => router.history.back());
    await screen.findByText('Matches of a (ok)');
    loader.mockClear();
    await pick('Beta Club');
    await screen.findByText('Matches of b (ok)');
    expect(loader.mock.calls.map(([id]) => id)).toEqual(['b']);
  });

  it('keeps what other pages have cached', async () => {
    answers.b = () => 'failed';
    const router = await mount();
    await act(async () => router.navigate({ to: '/me' }));
    await act(async () => router.history.back());
    await screen.findByText('Matches of a (ok)');
    await pick('Beta Club');
    await within(await sheet()).findByRole('alert');
    await act(async () => router.navigate({ to: '/me' }));
    expect(meLoader).toHaveBeenCalledTimes(1);
  });

  it('lets the last tap win and drops an older answer', async () => {
    const slow = held();
    const quick = held();
    answers.b = slow.answer;
    answers.c = quick.answer;
    const router = await mount();
    await pick('Beta Club');
    await closed();
    await pick('Gamma Club');
    await act(async () => quick.resolve('ok'));
    await screen.findByText('Matches of c (ok)');
    await act(async () => slow.resolve('ok'));
    expect(router.state.location.search).toEqual({ community: 'c' });
    expect(screen.getByText('Now showing Gamma Club')).toBeTruthy();
    expect(screen.queryByText(/Matches of b/)).toBeNull();
  });

  it('stays when the community on screen is tapped during a switch', async () => {
    const reply = held();
    answers.b = reply.answer;
    const router = await mount();
    await pick('Beta Club');
    await closed();
    await pick('Alpha Club');
    expect(trigger().getAttribute('aria-label')).toBe('Alpha Club, switch community');
    await act(async () => reply.resolve('ok'));
    expect(router.state.location.search).toEqual({ community: 'a' });
    expect(screen.getByText('Matches of a (ok)')).toBeTruthy();
  });

  it('opens the sheet again on a failure, with the reason and focus on the tapped row', async () => {
    let fail = true;
    answers.b = () => (fail ? 'failed' : 'ok');
    const router = await mount();
    await pick('Beta Club');
    const dialog = await sheet();
    const notice = await within(dialog).findByRole('alert');
    expect(notice.textContent).toContain(
      "Couldn't open Beta Club. You're still in Alpha Club. Tap it to try again."
    );
    expect(dialog.textContent).not.toContain('follow your pick');
    const row = within(dialog).getByRole('button', { name: 'Beta Club' });
    await waitFor(() => expect(document.activeElement).toBe(row));
    expect(router.state.location.search).toEqual({ community: 'a' });
    expect(router.history.length).toBe(1);
    expect(screen.getByText('Matches of a (ok)')).toBeTruthy();

    fail = false;
    await userEvent.click(row);
    await screen.findByText('Matches of b (ok)');
    await closed();
  });

  it('treats a loader that throws as a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.b = () => Promise.reject(new Error('OPERATION_FAILED'));
    const router = await mount();
    await pick('Beta Club');
    expect((await within(await sheet()).findByRole('alert')).textContent).toContain(
      "Couldn't open Beta Club."
    );
    expect(router.state.location.search).toEqual({ community: 'a' });
  });

  it('explains a failure without a connection', async () => {
    answers.b = () => {
      online = false;
      return 'failed';
    };
    await mount();
    await pick('Beta Club');
    expect((await within(await sheet()).findByRole('alert')).textContent).toContain(
      "You're offline, so Beta Club couldn't open."
    );
  });

  it('says the player is no longer a member and removes the row', async () => {
    answers.b = () => 'notMember';
    await mount();
    await pick('Beta Club');
    const dialog = await sheet();
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      "You're no longer a member of Beta Club. You're still in Alpha Club."
    );
    expect(within(dialog).queryByRole('button', { name: 'Beta Club' })).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await closed();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the notice on the page, without the sheet, once the player moved on', async () => {
    const reply = held();
    answers.b = reply.answer;
    const router = await mount();
    await pick('Beta Club');
    await closed();
    await act(() => router.navigate({ to: '/me' }));
    await act(async () => reply.resolve('failed'));
    // The page may show something else and has nothing to tap: only what failed is said.
    expect((await screen.findByRole('alert')).textContent).toBe("!Couldn't open Beta Club.");
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.state.location.pathname).toBe('/me');
  });

  it('leaves out the community on screen and the tap when there is none', async () => {
    const reply = held();
    answers.b = reply.answer;
    const router = await mount({ start: '/dashboard' });
    await pickWithoutCurrent('Beta Club');
    await closed();
    await act(() => router.navigate({ to: '/me' }));
    await act(async () => reply.resolve('failed'));
    expect((await screen.findByRole('alert')).textContent).toBe("!Couldn't open Beta Club.");
  });

  it('says in the sheet what failed, without a community to stay in', async () => {
    answers.b = () => 'failed';
    await mount({ start: '/dashboard' });
    await pickWithoutCurrent('Beta Club');
    const notice = await within(await sheet()).findByRole('alert');
    expect(notice.textContent).toBe("!Couldn't open Beta Club. Tap it to try again.");
  });

  it('goes where a guard sends the preload instead of offering a retry', async () => {
    const router = await mount();
    loader.mockImplementation(async (id) => {
      // oxlint-disable-next-line typescript/only-throw-error -- a router redirect
      if (id === 'b') throw redirect({ to: '/me' });
      return { community: id, verdict: 'ok' };
    });
    await pick('Beta Club');
    await screen.findByRole('heading', { name: 'Me' });
    expect(router.state.location.pathname).toBe('/me');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Now showing Beta Club')).toBeNull();
  });

  it('does not pull the player back when the answer arrives late', async () => {
    const reply = held();
    answers.b = reply.answer;
    const router = await mount();
    await pick('Beta Club');
    await closed();
    await act(() => router.navigate({ to: '/me' }));
    await act(async () => reply.resolve('ok'));
    expect(router.state.location.pathname).toBe('/me');
  });

  it('follows the better address a screen asks for, with the same data', async () => {
    answers.b = () => ({
      destination: { to: '/dashboard', search: { community: 'b' }, hash: 'x' }
    });
    const router = await mount();
    await pick('Beta Club');
    await waitFor(() => expect(router.state.location.hash).toBe('x'));
    expect(loader.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
  });

  it.each(['es', 'pt-BR'] as const)('renders the sheet in %s', async (locale) => {
    const loaded = [alpha, beta, invitation, request];
    mocks.list.mockResolvedValue(loaded);
    await mount({ communities: loaded, locale });
    await userEvent.click(screen.getByRole('button', { name: /^Alpha Club/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain(locale === 'es' ? 'Solicitado hoy' : 'Pedido hoje');
    expect(dialog.textContent).not.toContain('communitySwitcher.');
  });
});
