/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n, type Locale } from '../src/i18n/config';
import type {
  AnsweredMatchRegistrationRequest,
  MatchRegistrationQueue,
  MatchRegistrationRequest,
  MatchRosterEntry,
  MyMatchRegistration
} from '../src/features/matches/match-registration-model';
import { makeMatchDetail } from './helpers/match-fixtures';

const mocks = vi.hoisted(() => ({
  decide: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>(),
  loaderData: vi.fn<() => unknown>(),
  routerState: vi.fn<() => unknown>()
}));

vi.mock('../src/features/matches/match-registration.functions', () => ({
  submitMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  decideMatchRegistration: mocks.decide,
  getMyMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  listMatchEventRegistrationRequests: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: mocks.invalidate }),
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select(mocks.routerState()),
  getRouteApi: () => ({
    useLoaderData: mocks.loaderData,
    useParams: () => ({ eventId: '00000000-0000-4000-8000-000000000001' })
  }),
  Link: ({
    children,
    to,
    params,
    ...props
  }: import('react').ComponentProps<'a'> & { to: string; params?: { eventId: string } }) => (
    <a href={params ? to.replace('$eventId', params.eventId) : to} {...props}>
      {children}
    </a>
  )
}));

import { Icon } from '../src/components/ui/Icon/Icon';
import { PlaceRequestsPage } from '../src/features/matches/PlaceRequestsPage';
import { RefreshStatusProvider } from '../src/components/RefreshStatusProvider';
import { reportRouteRead } from '../src/lib/authoritative-refresh';
import { PlaceRequestsPending } from '../src/features/matches/PlaceRequestsStates';
import { Route } from '../src/routes/_protected.matches.$eventId.requests';

const EVENT_ID = '00000000-0000-4000-8000-000000000001';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const MARIANA = id(2);
const RAFA = id(3);
const BEATRIZ = id(4);

const event = makeMatchDetail({
  event_id: EVENT_ID,
  venue_name: 'Padel Arena Central',
  event_type: 'competitive',
  competition_status: 'unranked',
  restriction_enabled: true,
  min_level: 3,
  max_level: 4,
  timezone: 'Europe/Madrid',
  starts_at: '2027-09-28T07:00:00.000Z',
  registration_cutoff_at: '2027-09-27T20:30:00.000Z',
  as_of: '2027-09-27T10:00:00.000Z'
});

function request(
  attempt: string,
  name: string | null,
  level: number | null,
  minute: number,
  extra: Partial<MatchRegistrationRequest> = {}
): MatchRegistrationRequest {
  return {
    user_id: attempt,
    attempt_id: attempt,
    display_name: name,
    display_level: level,
    is_provisional: false,
    registration_source: 'member',
    requested_at: `2027-09-27T09:${minute}:00.000Z`,
    eligible: true,
    ...extra
  };
}

const mariana = request(MARIANA, 'Mariana Costa', 3.6, 35);
const rafa = request(RAFA, 'Rafa Gómez', 4.1, 42);
const beatriz = request(BEATRIZ, 'Beatriz Romero', 3.5, 54, { registration_source: 'guest' });

function queue(extra: Partial<MatchRegistrationQueue> = {}): MatchRegistrationQueue {
  return {
    event_id: EVENT_ID,
    accepted_count: 2,
    playing_count: 0,
    reserve_count: 2,
    maximum_registrations: 4,
    registration_cutoff_at: event.registration_cutoff_at,
    // Out of order on purpose.
    requests: [beatriz, mariana, rafa],
    answered: [],
    ...extra
  };
}

function answered(
  source: MatchRegistrationRequest,
  extra: Partial<AnsweredMatchRegistrationRequest> = {}
): AnsweredMatchRegistrationRequest {
  const { eligible: _eligible, ...rest } = source;
  return {
    ...rest,
    outcome: 'accepted',
    decided_at: event.as_of,
    participation: 'reserve',
    group_number: null,
    reserve_position: 3,
    ...extra
  };
}

const roster: MatchRosterEntry[] = ['Thiago Reis', 'Ana Martins'].map((name, index) => ({
  display_name: name,
  display_level: index === 0 ? 3.82 : 3.78,
  is_provisional: false,
  participation: 'reserve',
  group_number: null,
  reserve_position: index + 1,
  registration_source: 'member',
  accepted_order: index + 1
}));

const organizer: MyMatchRegistration = {
  state: 'accepted',
  event_id: EVENT_ID,
  participation: 'reserve',
  accepted_order: 1,
  position: 1,
  registration_source: 'creator',
  requested_at: null,
  approved_at: null,
  accepted_at: '2027-09-01T00:00:00.000Z'
};

const afterMariana = () =>
  queue({
    accepted_count: 3,
    reserve_count: 3,
    requests: [rafa, beatriz],
    answered: [answered(mariana)]
  });

type PageProps = Partial<import('react').ComponentProps<typeof PlaceRequestsPage>>;

function tree(value: MatchRegistrationQueue, locale: Locale = 'en') {
  return (
    <I18nextProvider i18n={createI18n(locale)}>
      <PlaceRequestsPage event={event} queue={value} roster={roster} registration={organizer} />
    </I18nextProvider>
  );
}

const i18n = createI18n('en');

function mount(value = queue(), props: PageProps = {}) {
  const page = (next: MatchRegistrationQueue) => (
    <I18nextProvider i18n={i18n}>
      <PlaceRequestsPage
        event={event}
        queue={next}
        roster={roster}
        registration={organizer}
        {...props}
      />
    </I18nextProvider>
  );
  const view = render(page(value));
  const show = (next: MatchRegistrationQueue) => view.rerender(page(next));
  /** The command's own read hands the page `next`. */
  const reads = (next: MatchRegistrationQueue) =>
    mocks.invalidate.mockImplementation(async () => show(next));
  return { ...view, show, reads, user: userEvent.setup() };
}

const titles = () => screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent);
const button = (name: string) => screen.getByRole('button', { name });
const live = () => screen.getAllByRole('status').map((node) => node.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.invalidate.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  // A successful read also lifts any block left by an unknown outcome.
  reportRouteRead(true);
});

describe('place requests route', () => {
  function open(data: Record<string, unknown>) {
    mocks.loaderData.mockReturnValue({
      event,
      failed: false,
      isCreator: true,
      queue: queue(),
      queueFailed: false,
      roster,
      registration: organizer,
      ...data
    });
    const Component = Route.options.component!;
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <Component />
      </I18nextProvider>
    );
  }

  it('opens for the organizer', () => {
    open({});
    expect(screen.getByRole('list', { name: 'Oldest first' })).toBeTruthy();
  });

  it('says the first read failed, then announces that the requests loaded', async () => {
    const data = {
      event,
      failed: false,
      isCreator: true,
      queue: null as MatchRegistrationQueue | null,
      queueFailed: true,
      roster,
      registration: organizer
    };
    mocks.loaderData.mockImplementation(() => data);
    const Component = Route.options.component!;
    const view = () => (
      <I18nextProvider i18n={i18n}>
        <Component />
      </I18nextProvider>
    );
    const { rerender } = render(view());
    expect(screen.getByRole('heading', { level: 1, name: "Requests didn't load" })).toBeTruthy();
    expect(
      screen.getByText('Nobody has lost their turn. Check your connection and try again.')
    ).toBeTruthy();
    mocks.invalidate.mockImplementation(async () => {
      Object.assign(data, { queue: queue(), queueFailed: false });
      rerender(view());
    });
    await userEvent.setup().click(button('Try again'));
    await waitFor(() => expect(live()).toContain('Requests loaded.'));
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: '3 requests for 2 places' })
    );
  });

  it.each([
    ['cancelled', 'This match was cancelled.'],
    ['started', 'This match has started.']
  ])('takes no answers once the match is %s', (phase, text) => {
    open({
      eventManagement: {
        status: phase === 'cancelled' ? 'cancelled' : 'open',
        phase,
        results_protected: false,
        actions: {}
      }
    });
    expect(screen.getByText(new RegExp(text))).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to match' }).getAttribute('href')).toBe(
      `/matches/${EVENT_ID}`
    );
    expect(screen.queryByRole('button', { name: /^(Approve|Decline)/ })).toBeNull();
  });

  it.each([
    ['anybody else', { isCreator: false }],
    ['an unknown match', { event: null, isCreator: false }]
  ])('tells %s nothing about the requests', (_who, data) => {
    open(data);
    expect(screen.getByText('This match is unavailable.')).toBeTruthy();
    expect(screen.queryByText('Mariana Costa')).toBeNull();
  });
});

describe('place requests page', () => {
  it('lists requests oldest first and says what a yes does', () => {
    mount();
    expect(screen.getByRole('heading', { level: 1, name: '3 requests for 2 places' })).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Oldest first' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(titles()).toEqual(['Mariana Costa', 'Rafa Gómez', 'Beatriz Romero']);
    expect(screen.getByText('With Mariana, the group averages 3.73')).toBeTruthy();
    expect(screen.getByText('Above your 3.0–4.0')).toBeTruthy();
    expect(screen.getByText('Guest')).toBeTruthy();
    expect(screen.getByText('Mariana is not in yet')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'See the players' })).toBeNull();
  });

  it('marks a provisional player and names one without a name', () => {
    mount(queue({ requests: [{ ...mariana, display_name: null, is_provisional: true }] }));
    expect(screen.getByText(createI18n('en').t('player.provisional.badge'))).toBeTruthy();
    expect(button('Approve request from Player')).toBeTruthy();
  });

  it('approves in place, announces it once and moves to the next open card', async () => {
    const { user, reads } = mount();
    mocks.decide.mockResolvedValue({ status: 'approved', replayed: false, registration: {} });
    reads(afterMariana());
    await user.click(button('Approve request from Mariana Costa'));
    expect(mocks.decide).toHaveBeenCalledWith({
      data: { event_id: EVENT_ID, attempt_id: MARIANA, decision: 'approve' }
    });
    expect(titles()).toEqual(['Mariana is in', 'Rafa Gómez', 'Beatriz Romero']);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Rafa Gómez' }))
    );
    expect(screen.getByText('Mariana is in and has been told.')).toBeTruthy();
    expect(live().filter(Boolean)).toEqual(['Mariana is in. Group 1']);
  });

  it('holds newer reads and the other cards while an answer is saved', async () => {
    const { user, show } = mount();
    let resolve!: (value: unknown) => void;
    mocks.decide.mockReturnValue(new Promise((done) => (resolve = done)));
    await user.click(button('Approve request from Mariana Costa'));
    await user.click(button('Approve request from Mariana Costa'));
    expect(mocks.decide).toHaveBeenCalledTimes(1);
    expect(button('Approve request from Rafa Gómez').getAttribute('aria-disabled')).toBe('true');
    show(afterMariana());
    expect(titles()).toContain('Mariana Costa');
    await act(async () => resolve({ status: 'error', code: 'unavailable' }));
    expect(titles()).toContain('Mariana is in');
  });

  it('says an approval failed and keeps the request', async () => {
    const { user } = mount();
    mocks.decide.mockResolvedValue({ status: 'error', code: 'unavailable' });
    await user.click(button('Approve request from Mariana Costa'));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not save. Try again.');
    expect(titles()).toContain('Mariana Costa');
  });

  it('declines only from the sheet and focuses the next open card', async () => {
    const { user, reads } = mount();
    await user.click(button('Decline request from Rafa Gómez'));
    const sheet = await screen.findByRole('dialog', { name: 'Decline Rafa?' });
    expect(sheet.textContent).toContain('Rafa can ask again until registration closes');
    expect(mocks.decide).not.toHaveBeenCalled();
    mocks.decide.mockResolvedValue({ status: 'rejected', replayed: false, registration: {} });
    reads(
      queue({
        requests: [mariana, beatriz],
        answered: [answered(rafa, { outcome: 'rejected', participation: null })]
      })
    );
    await user.click(within(sheet).getByRole('button', { name: 'Decline request' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Beatriz Romero' }))
    );
    expect(titles()).toEqual(['Mariana Costa', 'Rafa was declined', 'Beatriz Romero']);
    expect(live().filter(Boolean)).toEqual(['Rafa was declined. They have been told']);
  });

  it.each(['Keep request', 'Escape'])('returns to the button after %s', async (way) => {
    const { user } = mount();
    await user.click(button('Decline request from Rafa Gómez'));
    await screen.findByRole('dialog');
    if (way === 'Escape') await user.keyboard('{Escape}');
    else await user.click(button(way));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(button('Decline request from Rafa Gómez'))
    );
    expect(mocks.decide).not.toHaveBeenCalled();
  });

  it('keeps an error inside the sheet', async () => {
    const { user } = mount();
    mocks.decide.mockResolvedValue({ status: 'error', code: 'unavailable' });
    await user.click(button('Decline request from Rafa Gómez'));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Decline request' }));
    expect((await within(sheet).findByRole('alert')).textContent).toContain(
      'Could not save. Try again.'
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('offers the reserve queue once no group can take more', () => {
    mount(
      queue({
        accepted_count: 4,
        playing_count: 4,
        reserve_count: 0,
        maximum_registrations: 6,
        requests: [beatriz]
      })
    );
    // A further group can't form under a maximum of 6.
    expect(screen.getByRole('heading', { level: 1, name: 'The group is full' })).toBeTruthy();
    expect(button('Add to reserve: Beatriz Romero').textContent).toContain('Add to reserve');
  });

  it.each(['en', 'es', 'pt-BR'] as const)(
    'starts every button name with its visible label (%s)',
    (locale) => {
      const t = createI18n(locale).t;
      for (const [label, named] of [
        ['matchRegistration.queue.approve', 'matchRegistration.queue.approveLabel'],
        ['matchRegistration.queue.decline', 'matchRegistration.queue.declineLabel'],
        [
          'matchRegistration.requests.card.addToReserve',
          'matchRegistration.requests.card.addToReserveLabel'
        ]
      ] as const)
        expect(t(named, { name: 'Ana' }).startsWith(t(label))).toBe(true);
    }
  );

  it('leaves only Decline for somebody who cannot be added', () => {
    mount(queue({ requests: [{ ...rafa, eligible: false }] }));
    expect(titles()).toEqual(["Rafa can't be added"]);
    expect(button('Decline request from Rafa Gómez')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull();
  });

  it('keeps the answers and leads to the players once all are answered', () => {
    mount(
      queue({
        requests: [],
        answered: [answered(mariana, { participation: 'playing', group_number: 1 })]
      })
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Everyone has an answer' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Your answers' })).toBeTruthy();
    expect(screen.getByText('Group 1 · just now')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See the players' }).getAttribute('href')).toBe(
      `/matches/${EVENT_ID}/players`
    );
  });

  it('announces a new request at the end without moving focus', () => {
    const { show } = mount(queue({ requests: [mariana] }));
    const focused = button('Approve request from Mariana Costa');
    focused.focus();
    show(queue({ requests: [mariana, rafa] }));
    expect(titles()).toEqual(['Mariana Costa', 'Rafa Gómez']);
    expect(live().filter(Boolean)).toEqual(['New request from Rafa Gómez.']);
    expect(document.activeElement).toBe(focused);
  });

  it('renders on the server in the match zone for every locale', () => {
    for (const locale of ['en', 'es', 'pt-BR'] as const)
      expect(renderToString(tree(queue(), locale))).toMatch(/22:30|10:30/);
  });
});

describe('place requests states', () => {
  const approveMariana = 'Approve request from Mariana Costa';
  const refused = (code: string) => mocks.decide.mockResolvedValue({ status: 'error', code });
  const h1 = (name: string) => screen.getByRole('heading', { level: 1, name });
  const alerts = () => screen.queryAllByRole('alert').map((node) => node.textContent);
  const answers = () => screen.queryAllByRole('button', { name: /^(Approve|Decline|Add )/ });
  const setOnline = (value: boolean) => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value });
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  };
  afterEach(() => setOnline(true));

  it('says a request changed and keeps the others open', async () => {
    const { user, reads } = mount();
    refused('requester_ineligible');
    reads(queue({ requests: [{ ...mariana, eligible: false }, rafa, beatriz] }));
    await user.click(button(approveMariana));
    expect(titles()).toEqual(["Mariana can't be added", 'Rafa Gómez', 'Beatriz Romero']);
    // Under the title, and once for assistive technology.
    const said = "Mariana's request changed before your answer.";
    expect(screen.getAllByText(said)).toHaveLength(2);
    expect(live()).toContain(said);
    expect(screen.getByText('Changed')).toBeTruthy();
    // The card changes its layout, which mounts a new heading: focus is on that one.
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: "Mariana can't be added" })
    );
    expect(button('Approve request from Rafa Gómez')).toBeTruthy();
    expect(alerts()).toEqual([]);
  });

  it('says a request already has an answer and shows it', async () => {
    const { user, reads } = mount();
    refused('already_resolved');
    reads(afterMariana());
    await user.click(button(approveMariana));
    expect(alerts()).toEqual(['!This request was already answered.']);
    expect(titles()).toContain('Mariana is in');
  });

  it('says a request is gone', async () => {
    const { user, reads } = mount();
    refused('not_found');
    reads(queue({ requests: [rafa, beatriz] }));
    await user.click(button(approveMariana));
    expect(alerts()).toEqual(['!This request is no longer available.']);
    expect(titles()).toEqual(['Rafa Gómez', 'Beatriz Romero']);
  });

  it('turns to the closed state when registration closed before the answer', async () => {
    const { user } = mount();
    refused('closed');
    await user.click(button(approveMariana));
    expect(h1('Registration closed')).toBeTruthy();
    expect(screen.getByText('3 requests ended without an answer.')).toBeTruthy();
    expect(titles()).toEqual([
      'Mariana got no answer',
      'Rafa got no answer',
      'Beatriz got no answer'
    ]);
    // The expiry has not run, so nobody is said to have been told.
    expect(screen.queryByText('They have been told')).toBeNull();
    expect(screen.getByRole('list', { name: 'Requests' })).toBeTruthy();
    expect(screen.getByText('Groups are final.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See the players' })).toBeTruthy();
    expect(answers()).toEqual([]);
  });

  it('shows the expired requests and the earlier answers after closing', () => {
    mount(
      queue({
        requests: [],
        answered: [
          answered(mariana, { participation: 'playing', group_number: 1 }),
          answered(beatriz, { outcome: 'expired', participation: null })
        ]
      }),
      { event: { ...event, as_of: event.registration_cutoff_at } }
    );
    expect(h1('Registration closed')).toBeTruthy();
    expect(screen.getByText('1 request ended without an answer.')).toBeTruthy();
    expect(screen.getByText('Beatriz got no answer')).toBeTruthy();
    expect(screen.getByText('They have been told')).toBeTruthy();
    expect(screen.getByText(/^Group 1 · at /)).toBeTruthy();
  });

  /** A page whose registration closes `ms` from now. */
  const closingIn = (ms: number) => {
    const now = Date.now();
    return mount(queue({ registration_cutoff_at: new Date(now + ms).toISOString() }), {
      event: { ...event, as_of: new Date(now).toISOString() }
    });
  };

  it('claims no more than that it closed after a decline without an answer', async () => {
    const { user } = closingIn(1500);
    refused('unavailable');
    await user.click(button('Decline request from Rafa Gómez'));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Decline request' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 3000 });
    expect(alerts()).toEqual(['iRegistration closed']);
  });

  it('says the request was not declined when the server answers closed', async () => {
    const { user } = mount();
    refused('closed');
    await user.click(button('Decline request from Rafa Gómez'));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Decline request' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(alerts()).toEqual(['iRegistration closed, so the request was not declined.']);
  });

  it('says nobody is in while an approved player still has to confirm', async () => {
    const { user, reads } = mount();
    mocks.decide.mockResolvedValue({ status: 'approved', replayed: false, registration: {} });
    reads(
      queue({
        requests: [rafa, beatriz],
        answered: [answered(mariana, { participation: null, reserve_position: null })]
      })
    );
    await user.click(button(approveMariana));
    expect(titles()).toContain('Mariana was approved');
    expect(screen.queryByText('Mariana is in and has been told.')).toBeNull();
    expect(screen.getByText('There is room for everyone.')).toBeTruthy();
  });

  it('marks a missing level with the question icon', () => {
    mount(queue({ requests: [{ ...rafa, display_level: null }] }));
    const icon = render(<Icon name="circle-question-mark" />).container.innerHTML;
    const flag = screen.getByText('No level yet').closest('span')!;
    expect(flag.parentElement!.innerHTML).toContain(icon);
  });

  it('closes at the closing time, with the decline sheet open', async () => {
    const { user } = closingIn(400);
    await user.click(button('Decline request from Rafa Gómez'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 2000 });
    expect(alerts()).toEqual(['iRegistration closed, so the request was not declined.']);
    expect(h1('Registration closed')).toBeTruthy();
    expect(answers()).toEqual([]);
    expect(mocks.decide).not.toHaveBeenCalled();
  });

  it('keeps the request pending and offers only Decline once the limit is reached', async () => {
    const { user, reads } = mount();
    refused('full');
    reads(queue({ accepted_count: 4, reserve_count: 4 }));
    await user.click(button(approveMariana));
    expect(h1('The match is full')).toBeTruthy();
    expect(
      screen.getByText('This match has reached its 4-player limit. You can still decline.')
    ).toBeTruthy();
    expect(screen.getByText("Mariana can't be approved while the match is full")).toBeTruthy();
    expect(titles()).toContain('Mariana Costa');
    expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull();
    expect(button('Decline request from Mariana Costa')).toBeTruthy();
    expect(alerts()).toEqual([]);
  });

  it.each(['started', 'cancelled', 'result_protected'])(
    'shows the unavailable screen when the answer says %s',
    async (code) => {
      const { user } = mount();
      refused(code);
      await user.click(button(approveMariana));
      expect(screen.getByRole('heading', { name: 'Match changes locked' })).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Back to match' })).toBeTruthy();
      expect(screen.queryByText('Mariana Costa')).toBeNull();
    }
  );

  it('shows "not available" to somebody who no longer organizes', async () => {
    const { user } = mount();
    refused('forbidden');
    await user.click(button(approveMariana));
    expect(screen.getByText('This match is unavailable.')).toBeTruthy();
    expect(screen.queryByText('Mariana Costa')).toBeNull();
    // Nothing to retry, so no button that would do nothing.
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says on the card that an answer was not saved, after reading again', async () => {
    const { user } = mount();
    refused('unavailable');
    await user.click(button(approveMariana));
    const card = screen.getByRole('heading', { name: 'Mariana Costa' }).closest('li')!;
    expect(within(card).getByRole('alert').textContent).toContain('Could not save. Try again.');
    expect(mocks.invalidate).toHaveBeenCalled();
    expect(button(approveMariana).getAttribute('aria-disabled')).not.toBe('true');
  });

  it('blocks answering after an unknown outcome until a read succeeds', async () => {
    const user = userEvent.setup();
    const view = () => (
      <RefreshStatusProvider>
        <I18nextProvider i18n={i18n}>
          <PlaceRequestsPage event={event} queue={queue()} roster={roster} />
        </I18nextProvider>
      </RefreshStatusProvider>
    );
    const { unmount } = render(view());
    mocks.decide.mockRejectedValue(new Error('network'));
    mocks.invalidate.mockRejectedValue(new Error('network'));
    await user.click(button(approveMariana));
    const blocked = () => {
      expect(titles()).toHaveLength(3);
      for (const node of answers()) expect(node.getAttribute('aria-disabled')).toBe('true');
    };
    blocked();
    await user.click(button(approveMariana));
    expect(mocks.decide).toHaveBeenCalledTimes(1);

    // Leaving and coming back does not lift it: the page reads again, and that fails too.
    unmount();
    render(view());
    await waitFor(() => expect(button('Try again')).toBeTruthy());
    blocked();

    mocks.invalidate.mockResolvedValue(undefined);
    await user.click(button('Try again'));
    await waitFor(() =>
      expect(button(approveMariana).getAttribute('aria-disabled')).not.toBe('true')
    );
  });

  it('shows the saved answer when only the response was lost', async () => {
    const { user, reads } = mount();
    mocks.decide.mockRejectedValue(new Error('network'));
    reads(afterMariana());
    await user.click(button(approveMariana));
    expect(titles()).toContain('Mariana is in');
    expect(alerts()).toEqual([]);
  });

  it('keeps loaded requests readable offline, with answers disabled', async () => {
    const { user } = mount();
    act(() => setOnline(false));
    expect(screen.getByText("You're offline. Reconnect to answer.")).toBeTruthy();
    expect(titles()).toHaveLength(3);
    for (const node of answers()) expect(node.getAttribute('aria-disabled')).toBe('true');
    await user.click(button(approveMariana));
    expect(mocks.decide).not.toHaveBeenCalled();
  });

  it('explains what shows up here when there never was a request', () => {
    mount(queue({ requests: [] }));
    expect(h1('No place requests')).toBeTruthy();
    expect(
      screen.getByText('Requests from guests and players outside the level range show up here.')
    ).toBeTruthy();
    // The court stays below it.
    expect(screen.getByText('Padel Arena Central')).toBeTruthy();
  });
});

describe('place requests loading', () => {
  function pending(from: string | undefined) {
    mocks.routerState.mockReturnValue({
      isLoading: true,
      location: { pathname: `/matches/${EVENT_ID}/requests` },
      resolvedLocation: from === undefined ? undefined : { pathname: from }
    });
    render(
      <I18nextProvider i18n={i18n}>
        <PlaceRequestsPending>previous page</PlaceRequestsPending>
      </I18nextProvider>
    );
  }

  it('draws placeholders with a text status after the usual delay', () => {
    vi.useFakeTimers();
    pending('/notifications');
    expect(screen.getByText('previous page')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('status').textContent).toBe('Loading requests…');
    expect(screen.queryByText('previous page')).toBeNull();
    vi.useRealTimers();
  });

  it('leaves the match on screen when coming from it', () => {
    vi.useFakeTimers();
    pending(`/matches/${EVENT_ID}`);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('previous page')).toBeTruthy();
    vi.useRealTimers();
  });
});
