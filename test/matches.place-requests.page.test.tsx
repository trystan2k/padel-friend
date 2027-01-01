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
  loaderData: vi.fn<() => unknown>()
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
  getRouteApi: () => ({ useLoaderData: mocks.loaderData }),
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

import { PlaceRequestsPage } from '../src/features/matches/PlaceRequestsPage';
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

function tree(value: MatchRegistrationQueue, locale: Locale = 'en') {
  return (
    <I18nextProvider i18n={createI18n(locale)}>
      <PlaceRequestsPage event={event} queue={value} roster={roster} registration={organizer} />
    </I18nextProvider>
  );
}

const i18n = createI18n('en');

function mount(value = queue()) {
  const view = render(tree(value));
  const show = (next: MatchRegistrationQueue) =>
    view.rerender(
      <I18nextProvider i18n={i18n}>
        <PlaceRequestsPage event={event} queue={next} roster={roster} registration={organizer} />
      </I18nextProvider>
    );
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
afterEach(cleanup);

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
    expect(button('Add Beatriz Romero to the reserve queue').textContent).toContain(
      'Add to reserve'
    );
  });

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
