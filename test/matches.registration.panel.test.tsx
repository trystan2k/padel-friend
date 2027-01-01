/** @vitest-environment jsdom */
import * as stylex from '@stylexjs/stylex';
import { accessibilityStyles } from '../src/components/accessibility.styles';
import { controlStyles } from '../src/components/ui/control.styles';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { Locale } from '../src/i18n/config';
import type { MyMatchRegistration } from '../src/features/matches/match-registration-model';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';

const mocks = vi.hoisted(() => ({
  submit: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  decide: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>()
}));

vi.mock('../src/features/matches/match-registration.functions', () => ({
  submitMatchRegistration: mocks.submit,
  decideMatchRegistration: mocks.decide,
  getMyMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  listMatchEventRegistrationRequests: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: mocks.invalidate }),
  Link: ({ children, to }: { children: import('react').ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  )
}));

import { MatchDetailPage } from '../src/features/matches/MatchDetailPage';
import type { MatchRosterEntry } from '../src/features/matches/match-registration-model';
import type { MatchEventDetail } from '../src/features/matches/match-contracts';
import {
  MatchRegistrationPanel,
  matchRegistrationAction
} from '../src/features/matches/MatchRegistrationPanel';
import { panelProps } from './helpers/match-panel-props';
import type { MatchEventCard } from '../src/features/matches/match-contracts';
import { makeMatchCard, makeMatchDetail } from './helpers/match-fixtures';
import { makeMatchManagement } from './helpers/match-management-capabilities';

const EVENT_ID = '00000000-0000-4000-8000-000000000001';

function event(extra: Partial<MatchEventCard> = {}) {
  // The event window is derived from the wall clock so the fixture can never
  // age into the cutoff-passed state: a hardcoded cutoff (previously
  // 2026-10-20T17:30Z) silently flipped every later run to the closed state.
  const startsAtMs = Date.now() + 9 * 60 * 60 * 1000;
  return makeMatchCard({
    event_id: EVENT_ID,
    venue_name: 'Court Central',
    timezone: 'UTC',
    starts_at: new Date(startsAtMs).toISOString(),
    registration_cutoff_at: new Date(startsAtMs - 60 * 60 * 1000).toISOString(),
    accepted_count: 6,
    playing_count: 4,
    reserve_count: 2,
    reserve_not_playing_count: 0,
    group_count: 1,
    more_needed: 2,
    maximum_registrations: 8,
    registration_open: true,
    caller_eligibility: 'member',
    caller_requires_approval: false,
    caller_is_invited: false,
    caller_badge: 'playing',
    restriction_enabled: true,
    min_level: 2.5,
    max_level: 5,
    is_past: false,
    ...extra
  });
}

const none: MyMatchRegistration = { state: 'none' };
const pending: MyMatchRegistration = {
  state: 'pending',
  event_id: EVENT_ID,
  registration_source: 'member',
  requested_at: '2026-10-18T09:30:00.000Z'
};
function accepted(
  extra: Partial<Extract<MyMatchRegistration, { state: 'accepted' }>> = {}
): MyMatchRegistration {
  return {
    state: 'accepted',
    event_id: EVENT_ID,
    participation: 'playing',
    accepted_order: 6,
    position: 6,
    registration_source: 'member',
    requested_at: '2026-10-18T09:00:00.000Z',
    approved_at: '2026-10-18T09:41:00.000Z',
    accepted_at: '2026-10-18T09:41:00.000Z',
    ...extra
  };
}
const rejected: MyMatchRegistration = {
  state: 'rejected',
  event_id: EVENT_ID,
  registration_source: 'member',
  resolved_at: '2026-10-18T09:50:00.000Z'
};
const expired: MyMatchRegistration = {
  state: 'expired',
  event_id: EVENT_ID,
  registration_source: 'member',
  resolved_at: '2026-10-20T17:30:00.000Z'
};

function mount(
  eventValue: MatchEventCard,
  registration: MyMatchRegistration,
  locale: Locale = 'en',
  unavailable?: 'closed'
) {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <MatchRegistrationPanel
        unavailable={unavailable}
        {...panelProps()}
        event={eventValue}
        registration={registration}
      />
    </I18nextProvider>
  );
}

function mountPending(eventValue: MatchEventCard, invitationPending: boolean) {
  return render(
    <I18nextProvider i18n={createI18n('en')}>
      <MatchRegistrationPanel
        {...panelProps()}
        event={eventValue}
        registration={none}
        invitationPending={invitationPending}
      />
    </I18nextProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.invalidate.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('match registration panel', () => {
  it('announces an uncertain network outcome as an alert without moving keyboard focus', async () => {
    mocks.submit.mockRejectedValue(new TypeError('Network failed'));
    mount(event(), none);
    const button = screen.getByRole('button', { name: en.matchRegistration.join.button });
    await userEvent.setup().click(button);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(en.pwa.offline.unconfirmed)
    );
    expect(document.activeElement).toBe(button);
    expect(screen.queryByText(en.matchRegistration.feedback.accepted)).toBeNull();
  });

  it('is the sticky bar alone before the caller has a place', () => {
    mount(event(), none);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(document.querySelectorAll('[data-match-action-bar]')).toHaveLength(1);
  });

  it.each([rejected, expired])(
    'offers an immediate open-community join after a terminal invitation/request',
    async (registration) => {
      mocks.submit.mockResolvedValue({ status: 'accepted', registration: accepted() });
      mount(event(), registration);
      await userEvent.click(screen.getByRole('button', { name: en.matchRegistration.join.button }));
      await waitFor(() =>
        expect(mocks.submit).toHaveBeenCalledWith({ data: { event_id: EVENT_ID } })
      );
      expect(mocks.invalidate).toHaveBeenCalled();
    }
  );

  const closedNow = () => new Date(Date.now() - 1000).toISOString();

  it.each(['closed', 'full'] as const)(
    'ends the %s state with another way forward and no disabled button',
    (state) => {
      mount(
        state === 'closed'
          ? event({ registration_open: false, registration_cutoff_at: closedNow() })
          : event({ accepted_count: 8, maximum_registrations: 8, registration_open: false }),
        none,
        'en',
        state === 'closed' ? 'closed' : undefined
      );
      expect(
        screen.getByText(en.matches.detail.action[state === 'closed' ? 'closed' : 'limit'])
      ).toBeTruthy();
      expect(
        screen
          .getByRole('link', { name: en.matches.detail.action.findAnother })
          .getAttribute('href')
      ).toBe('/matches');
      expect(screen.queryByRole('button')).toBeNull();
    }
  );

  const bar = (
    extra: Parameters<typeof event>[0],
    placement: Parameters<typeof panelProps>[0] = {}
  ) =>
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchRegistrationPanel
          {...panelProps(placement)}
          event={event(extra)}
          registration={none}
        />
      </I18nextProvider>
    );

  it.each([
    [
      'a group that is filling',
      {},
      {},
      'Your 3.82 fits. You play once the group has four.',
      'Join match'
    ],
    [
      'the fourth place',
      {},
      { completes: true },
      'Your 3.82 fits. With you, the group is ready.',
      'Join match'
    ],
    [
      'no level to compare',
      {},
      { fittingLevel: null },
      'You play once the group has four.',
      'Join match'
    ],
    [
      'only the reserve queue',
      {},
      { forecast: { kind: 'reserve', position: 3 } },
      'You play if someone leaves.',
      'Join reserve queue'
    ],
    [
      'approval combined with a reserve place',
      { caller_requires_approval: true },
      { forecast: { kind: 'reserve', position: 3 } },
      'No place is held until the organizer approves.',
      'Request to play'
    ]
  ] as const)('words the bar for %s', (_case, extra, placement, helper, label) => {
    bar(extra, placement);
    expect(screen.getByText(helper)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: label }).disabled).toBe(false);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('offers no join button for an invite-only match the caller was not invited to', () => {
    bar({ caller_eligibility: null, visibility: 'invite_only' });
    expect(screen.getByText(en.matchRegistration.feedback.inviteOnly)).toBeTruthy();
    expect(screen.getByRole('link', { name: en.matches.detail.action.findAnother })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('submits a direct join, announces confirmation and invalidates the router', async () => {
    mocks.submit.mockResolvedValue({ status: 'accepted', registration: accepted() });
    mount(event(), none);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: en.matchRegistration.join.button }));
    await waitFor(() =>
      expect(screen.getByText(en.matchRegistration.feedback.accepted)).toBeTruthy()
    );
    expect(mocks.submit).toHaveBeenCalledWith({ data: { event_id: EVENT_ID } });
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it.each([
    ['a join', 'accepted', accepted({ participation: 'reserve' }), 'accepted'],
    ['a request', 'pending', pending, 'pending']
  ] as const)('tells screen readers once about %s, showing no line', async (...row) => {
    const [, status, registration, key] = row;
    mocks.submit.mockResolvedValue({ status, registration });
    mount(event(), none);
    const before = screen.getAllByRole('status');
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: en.matchRegistration.join.button }));
    const message = en.matchRegistration.feedback[key];
    await waitFor(() => expect(screen.getByText(message)).toBeTruthy());
    const node = screen.getByText(message);
    expect(node.className).toBe(stylex.props(accessibilityStyles.visuallyHidden).className);
    expect(node.getAttribute('aria-live')).toBe('polite');
    // The same polite region as before the join, so the change is heard.
    expect(before).toContain(node);
    expect(screen.getAllByText(message)).toHaveLength(1);
    expect(message).not.toContain('confirmed');
  });

  it('renders the request CTA for an out-of-range caller and announces the pending request', async () => {
    mocks.submit.mockResolvedValue({ status: 'pending', registration: pending });
    mount(event({ caller_eligibility: 'out_of_range', caller_requires_approval: true }), none);
    expect(screen.getByText(en.matches.detail.action.noPlaceHeld)).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: en.matchRegistration.join.requestButton }));
    await waitFor(() =>
      expect(screen.getByText(en.matchRegistration.feedback.pending)).toBeTruthy()
    );
  });

  it('requests approval for an out-of-range invitee while preserving invitation-only for an in-range invitee', () => {
    mount(
      event({
        caller_eligibility: 'out_of_range',
        caller_is_invited: true,
        caller_requires_approval: true
      }),
      none
    );
    expect(screen.getByText(en.matchRegistration.join.requestButton)).toBeTruthy();
    expect(screen.getByText(en.matches.detail.action.noPlaceHeld)).toBeTruthy();

    cleanup();
    mount(event({ caller_is_invited: true, visibility: 'invite_only' }), none);
    expect(
      screen.queryByRole('button', { name: en.matchRegistration.join.requestButton })
    ).toBeNull();
    expect(screen.queryByRole('button', { name: en.matchRegistration.join.button })).toBeNull();
  });

  it('steps Join and request aside while an invitation is pending so the sticky bar has one primary (Fyhbv)', () => {
    const mountWith = (invitationPending: boolean, extra = {}) =>
      mountPending(event({ caller_is_invited: true, ...extra }), invitationPending);
    mountWith(false);
    expect(screen.getByRole('button', { name: en.matchRegistration.join.button })).toBeTruthy();
    cleanup();
    mountWith(true);
    expect(screen.queryByRole('button', { name: en.matchRegistration.join.button })).toBeNull();
    expect(document.querySelector('[data-match-action-bar]')).toBeNull();
    cleanup();
    mountWith(true, { caller_eligibility: 'out_of_range', caller_requires_approval: true });
    expect(
      screen.queryByRole('button', { name: en.matchRegistration.join.requestButton })
    ).toBeNull();
    expect(document.querySelector('[data-match-action-bar]')).toBeNull();
  });

  it('offers request-again for a declined request and re-submits through the controller', async () => {
    mocks.submit.mockResolvedValue({ status: 'pending', registration: pending });
    mount(event({ caller_requires_approval: true }), rejected);
    expect(screen.getByText(en.matches.detail.action.noPlaceHeld)).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: en.matchRegistration.request.requestAgain }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1));
  });

  it('localizes the panel copy in pt-BR and es', () => {
    mount(event(), accepted(), 'pt-BR');
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    mount(event(), none, 'es');
    expect(screen.getByRole('button', { name: es.matchRegistration.join.button })).toBeTruthy();
    expect(screen.getByText(/Tu 3.82 encaja\./)).toBeTruthy();
  });

  it('disables the action and announces offline state', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    mount(event(), none);
    await waitFor(() =>
      expect(screen.getByText(en.matchRegistration.feedback.offline)).toBeTruthy()
    );
    expect(
      screen
        .getByRole('button', { name: en.matchRegistration.join.button })
        .hasAttribute('disabled')
    ).toBe(true);
  });

  it('marks the action busy and blocks a double submit while in flight', async () => {
    let resolveSubmit!: (value: unknown) => void;
    mocks.submit.mockReturnValue(
      new Promise((resolve) => {
        resolveSubmit = resolve;
      })
    );
    mount(event(), none);
    const button = screen.getByRole('button', { name: en.matchRegistration.join.button });
    const user = userEvent.setup();
    await user.click(button);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    await user.click(button);
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    resolveSubmit({ status: 'accepted', registration: accepted() });
    await waitFor(() =>
      expect(screen.getByText(en.matchRegistration.feedback.accepted)).toBeTruthy()
    );
  });

  it('surfaces an explicit capacity-filled outcome instead of a silent result', async () => {
    mocks.submit.mockResolvedValue({ status: 'error', code: 'full' });
    mount(event(), none);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: en.matchRegistration.join.button }));
    await waitFor(() => expect(screen.getByText(en.matchRegistration.feedback.full)).toBeTruthy());
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it('renders translated copy for a snake_case error code instead of the raw key', async () => {
    mocks.submit.mockResolvedValue({ status: 'error', code: 'pending_duplicate' });
    mount(event(), none);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: en.matchRegistration.join.button }));
    await waitFor(() =>
      expect(screen.getByText(en.matchRegistration.feedback.pendingDuplicate)).toBeTruthy()
    );
    expect(screen.queryByText('matchRegistration.feedback.pending_duplicate')).toBeNull();
    expect(screen.queryByText('matchRegistration.feedback.pendingDuplicate')).toBeNull();
  });

  it('retries a failed action and refreshes authoritative state after success', async () => {
    mocks.submit
      .mockResolvedValueOnce({ status: 'error', code: 'unavailable' })
      .mockResolvedValueOnce({ status: 'accepted', registration: accepted() });
    mount(event(), none);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: en.matchRegistration.join.button }));
    await waitFor(() =>
      expect(screen.getByText(en.matchRegistration.feedback.unavailable)).toBeTruthy()
    );
    expect(mocks.invalidate).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: en.matchRegistration.join.button }));
    await waitFor(() =>
      expect(screen.getByText(en.matchRegistration.feedback.accepted)).toBeTruthy()
    );
    expect(mocks.submit).toHaveBeenCalledTimes(2);
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it('switches to the closed state and revalidates at the cutoff while the screen is open', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-18T10:00:00.000Z'));
    mount(event({ registration_cutoff_at: '2026-10-18T10:00:30.000Z' }), none);
    expect(screen.getByRole('button', { name: en.matchRegistration.join.button })).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });
    expect(screen.getByText(en.matches.detail.action.closed)).toBeTruthy();
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it('closes by the server clock, not by a device running fast', async () => {
    vi.useFakeTimers();
    // The device is an hour ahead of the server.
    vi.setSystemTime(new Date('2026-10-18T11:00:00.000Z'));
    mocks.invalidate.mockRejectedValue(new Error('network'));
    const read = {
      ...event({ registration_cutoff_at: '2026-10-18T10:00:30.000Z' }),
      as_of: '2026-10-18T10:00:00.000Z'
    };
    mount(read, none);
    const join = () => screen.queryByRole('button', { name: en.matchRegistration.join.button });
    await act(() => vi.advanceTimersByTimeAsync(29_000));
    expect(join()).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(join()).toBeNull();
    expect(screen.getByText(en.matches.detail.action.closed)).toBeTruthy();
  });

  it('derives the CTA state purely from the flat event projection', () => {
    const now = Date.parse('2026-10-18T10:00:00.000Z');
    expect(matchRegistrationAction(event(), now)).toBe('join');
    expect(
      matchRegistrationAction(
        event({ caller_eligibility: 'nonmember', caller_requires_approval: true }),
        now
      )
    ).toBe('request');
    expect(
      matchRegistrationAction(event({ accepted_count: 8, maximum_registrations: 8 }), now)
    ).toBe('full');
    expect(
      matchRegistrationAction(event({ registration_cutoff_at: '2026-10-01T00:00:00.000Z' }), now)
    ).toBe('closed');
    expect(
      matchRegistrationAction(event({ caller_is_invited: true, visibility: 'invite_only' }), now)
    ).toBe('invited');
  });

  it('renders nothing while an invited caller still has to answer', () => {
    const { container } = mountPending(
      event({ caller_is_invited: true, visibility: 'invite_only' }),
      true
    );
    expect(container.firstChild).toBeNull();
  });

  it('gives an invited caller with nothing left to answer another way on', () => {
    mount(event({ caller_is_invited: true, visibility: 'invite_only' }), none);
    expect(screen.getByRole('link', { name: en.matches.detail.action.findAnother })).toBeTruthy();
  });
});

// The caller's place or request, as the page shows it below the hero.
const DAY = '2030-05-04T';
const own = (order: number): MatchRosterEntry => ({
  display_name: `Player ${order}`,
  display_level: 3,
  is_provisional: false,
  participation: order <= 4 ? 'playing' : 'reserve',
  group_number: order <= 4 ? 1 : null,
  reserve_position: order <= 4 ? null : order - 4,
  registration_source: 'member',
  accepted_order: order
});
const place = (extra: Partial<Extract<MyMatchRegistration, { state: 'accepted' }>> = {}) =>
  accepted({
    attempt_id: EVENT_ID,
    accepted_order: 2,
    position: 2,
    approved_at: null,
    ...extra
  });
const reserve = (order: number, approved = false) =>
  place({
    participation: 'reserve',
    accepted_order: order,
    position: order,
    approved_at: approved ? `${DAY}09:44:00.000Z` : null
  });
const gone = (
  state: 'withdrawn' | 'removed_by_creator',
  reason: string | null = null
): MyMatchRegistration => ({
  state,
  event_id: EVENT_ID,
  attempt_id: EVENT_ID,
  accepted_order: 2,
  accepted_at: `${DAY}08:00:00.000Z`,
  left_at: null,
  removal_reason: reason,
  registration_source: 'member'
});
function detail(extra: Partial<MatchEventDetail> = {}) {
  return makeMatchDetail({
    event_id: EVENT_ID,
    timezone: 'UTC',
    as_of: `${DAY}10:00:00.000Z`,
    starts_at: '2030-05-05T10:00:00.000Z',
    registration_cutoff_at: `${DAY}22:30:00.000Z`,
    accepted_count: 6,
    playing_count: 4,
    reserve_count: 2,
    group_count: 1,
    maximum_registrations: 12,
    registration_open: true,
    caller_eligibility: 'member',
    caller_requires_approval: false,
    caller_is_invited: false,
    is_past: false,
    ...extra
  });
}
const shut = {
  registration_open: false,
  registration_cutoff_at: '2020-05-04T22:30:00.000Z',
  as_of: `${DAY}23:00:00.000Z`
};
const queue = { accepted_count: 7, reserve_count: 3, maximum_registrations: 7 };

function page(
  registration: MyMatchRegistration,
  extra: Partial<MatchEventDetail> = {},
  props: { isCreator?: boolean } = {}
) {
  const value = detail(extra);
  const element = (next: MyMatchRegistration, nextExtra: Partial<MatchEventDetail>) => (
    <I18nextProvider i18n={i18n}>
      <MatchDetailPage
        roster={[1, 2, 3, 4, 5, 6].map(own)}
        management={makeMatchManagement()}
        event={{ ...value, ...nextExtra }}
        registration={next}
        {...props}
      />
    </I18nextProvider>
  );
  const view = render(element(registration, {}));
  return {
    ...view,
    refresh: (next: MyMatchRegistration, nextExtra: Partial<MatchEventDetail> = {}) =>
      view.rerender(element(next, nextExtra))
  };
}
const i18n = createI18n('en');
const card = en.matchRegistration.place;
const cardTitle = () => document.getElementById('match-registration-heading');
const announced = () => document.querySelector('main output[aria-live="polite"]')?.textContent;

describe('the status of a place or request', () => {
  const cases: Array<{
    name: string;
    registration: MyMatchRegistration;
    event?: Partial<MatchEventDetail>;
    title: string | null;
    body?: string;
    /** Card actions, by accessible name. */
    actions?: string[];
    /** Buttons of the sticky bar. */
    bar?: string[];
  }> = [
    {
      name: 'playing',
      registration: place(),
      title: "You're in Group 1",
      body: card.inGroupBody,
      actions: [card.seeGroup],
      bar: ['Share match']
    },
    {
      name: 'a group filling after a direct join',
      registration: reserve(6),
      title: null,
      bar: ['Share match']
    },
    {
      name: 'reserve queue',
      registration: reserve(7),
      event: queue,
      title: "You're reserve 3",
      body: card.reserveBody,
      actions: [card.leaveReserve],
      bar: ['Share match']
    },
    {
      name: 'closed before the group filled',
      registration: place({ participation: 'reserve_not_playing' }),
      event: shut,
      title: card.notPlayingTitle,
      body: card.notPlayingBody,
      actions: ['Find another match'],
      bar: []
    },
    {
      name: 'approved and playing',
      registration: place({ approved_at: `${DAY}09:41:00.000Z` }),
      title: "Approved: you're in Group 1",
      body: 'The organizer said yes at 9:41 AM.',
      actions: [card.seeGroup],
      bar: ['Share match']
    },
    {
      name: 'approved into a filling group',
      registration: reserve(6, true),
      title: card.fillingTitle,
      body: "The organizer said yes at 9:44 AM. We'll notify you when your group is complete.",
      actions: ['Leave match'],
      bar: ['Share match']
    },
    {
      name: 'approved into the queue',
      registration: reserve(7, true),
      event: queue,
      title: "Approved: you're reserve 3",
      body: 'The organizer said yes at 9:44 AM. You play if someone leaves.',
      actions: [card.leaveReserve],
      bar: ['Share match']
    },
    {
      name: 'declined',
      registration: rejected,
      event: { caller_requires_approval: true },
      title: card.declinedTitle,
      body: card.declinedBody,
      actions: ['Find another match'],
      bar: ['Request again']
    },
    {
      name: 'declined, joining is open now',
      registration: rejected,
      title: card.declinedTitle,
      actions: ['Find another match'],
      bar: ['Join match']
    },
    {
      name: 'declined and closed',
      registration: rejected,
      event: shut,
      title: card.declinedTitle,
      actions: ['Find another match'],
      bar: []
    },
    {
      name: 'expired',
      registration: expired,
      event: shut,
      title: card.expiredTitle,
      body: card.expiredBody,
      actions: ['Find another match'],
      bar: []
    },
    {
      name: 'left, can rejoin',
      registration: gone('withdrawn'),
      title: card.leftTitle,
      actions: [],
      bar: ['Rejoin']
    },
    {
      name: 'left and closed',
      registration: gone('withdrawn'),
      event: shut,
      title: card.leftTitle,
      actions: ['Find another match'],
      bar: []
    },
    {
      name: 'left, limit reached',
      registration: gone('withdrawn'),
      event: { maximum_registrations: 6 },
      title: card.leftTitle,
      actions: ['Find another match'],
      bar: []
    },
    {
      name: 'removed, can rejoin',
      registration: gone('removed_by_creator', 'Cannot attend'),
      title: card.removedTitle,
      body: 'Reason: Cannot attend',
      actions: [],
      bar: ['Rejoin']
    },
    {
      name: 'removed and closed',
      registration: gone('removed_by_creator', 'Cannot attend'),
      event: shut,
      title: card.removedTitle,
      body: 'Reason: Cannot attend',
      actions: ['Find another match'],
      bar: []
    },
    {
      name: 'must reconfirm',
      registration: {
        state: 'reconfirmation_required',
        event_id: EVENT_ID,
        attempt_id: EVENT_ID,
        accepted_order: 2,
        accepted_at: `${DAY}08:00:00.000Z`,
        registration_source: 'member',
        required_generation: 1,
        confirmed_generation: 0,
        registration_cutoff_at: `${DAY}22:30:00.000Z`
      },
      title: en.matches.reconfirmation.requiredBadge,
      actions: ['Leave match'],
      bar: []
    },
    {
      name: 'excluded from reconfirmation',
      registration: {
        state: 'reconfirmation_excluded',
        event_id: EVENT_ID,
        registration_source: 'member',
        resolved_at: `${DAY}22:30:00.000Z`
      },
      event: shut,
      title: card.missedTitle,
      body: en.matches.reconfirmation.excluded,
      actions: ['Find another match'],
      bar: []
    }
  ];

  it.each(cases)('$name', ({ registration, event: extra, title, body, actions = [], bar = [] }) => {
    page(registration, extra);
    expect(cardTitle()?.textContent ?? null).toBe(title);
    const section = cardTitle()?.closest('section');
    expect(section?.textContent ?? '').toContain(body ?? '');
    expect(
      [...(section?.querySelectorAll('a, button') ?? [])].map((control) => control.textContent)
    ).toEqual(actions);
    expect(
      [...document.querySelectorAll('[data-match-action-bar] button')].map(
        (control) => control.textContent
      )
    ).toEqual(bar);
    // No card links to a page of its own, and nothing is announced on the first view.
    expect(document.querySelector(`a[href="/matches/${EVENT_ID}"]`)).toBeNull();
    expect(announced() ?? '').toBe('');
  });

  it.each([
    [
      'one place left',
      { reserve_count: 3, accepted_count: 7 },
      'You play once one more player joins.'
    ],
    ['two places left', {}, 'You play once 2 more players join.'],
    ['a queue', queue, card.reserveBody]
  ])('never tells a waiting player they play: %s', (_case, extra, helper) => {
    page(reserve(6), extra);
    expect(screen.getByText(helper)).toBeTruthy();
    expect(screen.queryByText(card.inGroupBody)).toBeNull();
  });

  it('offers to leave until registration closes, then says why not', () => {
    const view = page(place());
    expect(
      screen.getByText('Leave before 10:30 PM tonight and someone else can play.')
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Leave match' })).toBeTruthy();
    view.refresh(place(), shut);
    expect(screen.getByText(card.plansClosed)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Leave match' })).toBeNull();
  });

  it('moves the price to the details once the player has a place', () => {
    page(place(), { price_minor: 850, currency: 'EUR' });
    expect(screen.getByText('€8.50 per player')).toBeTruthy();
    expect(screen.queryByText(en.matches.detail.facts.perPlayer)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share match' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Share match' })).toHaveLength(1);
  });

  it('shows the organizer who left a row and the way back', () => {
    page(gone('withdrawn'), {}, { isCreator: true });
    const ring = stylex.props(controlStyles.focusRing).className!.split(' ');
    expect([...screen.getByText(card.organizerOnly).classList]).toEqual(
      expect.arrayContaining(ring)
    );
    expect(screen.getByRole('button', { name: 'Rejoin' })).toBeTruthy();
    expect(screen.queryByText(card.leftTitle)).toBeNull();
  });

  it.each([
    ['a group filled', { playing_count: 8, group_count: 2 }, "Group 2 filled, so you're in."],
    ['a player left', {}, "A player left. You're now in Group 2."]
  ])('says the player moved up because %s, once and only on this visit', (_case, extra, body) => {
    const view = page(reserve(7), queue);
    const moved = place({ accepted_order: 7, position: 6 });
    view.refresh(moved, extra);
    expect(cardTitle()?.textContent).toBe(card.movedUpTitle);
    expect(screen.getByText(body)).toBeTruthy();
    expect(announced()).toBe(`${card.movedUpTitle}. ${body}`);
    expect(document.activeElement).toBe(document.body);
    view.refresh(moved, extra);
    expect(cardTitle()?.textContent).toBe(card.movedUpTitle);
    cleanup();
    page(moved, extra);
    expect(cardTitle()?.textContent).toBe("You're in Group 2");
  });

  it('moves focus to the new status once the player has asked for a place', () => {
    const view = page(none);
    expect(document.activeElement).toBe(document.body);
    view.refresh(pending);
    expect(document.activeElement).toBe(cardTitle());
    expect(cardTitle()?.textContent).toBe('Alex has your request');
  });

  it('moves focus to the card once the player has left', () => {
    const view = page(place());
    view.refresh(gone('withdrawn'));
    expect(document.activeElement).toBe(cardTitle());
  });

  it('announces a decision the player did not make', () => {
    const view = page(pending);
    view.refresh(rejected);
    expect(announced()).toBe(`${card.declinedTitle}. ${card.declinedBody}`);
  });

  it("leaves the player's own join to the bar to announce", () => {
    const view = page(none);
    view.refresh(place());
    expect(announced()).toBe('');
  });
});

describe('a request that waits for the organizer', () => {
  const copy = en.matchRegistration.waiting;
  const asked: MyMatchRegistration = { ...pending, requested_at: `${DAY}09:48:00.000Z` };
  const court = () => screen.getByRole('list', { name: 'Group 2 players' });
  const barText = () => document.querySelector('[data-match-action-bar]')?.textContent;

  it('says that no place is held, who decides and until when, with one way elsewhere', () => {
    page(asked);
    expect(screen.getByText(copy.pill)).toBeTruthy();
    expect(screen.getByText(copy.insight)).toBeTruthy();
    expect(screen.getByText(copy.claim)).toBeTruthy();
    expect(within(court()).getByText(copy.claimSpoken)).toBeTruthy();
    expect(screen.getByText('Alex has your request')).toBeTruthy();
    expect(screen.getByText('Sent 12 min. ago')).toBeTruthy();
    expect(screen.getByText(copy.hear)).toBeTruthy();
    expect(screen.getByText('An answer by Sat 10:30 PM, or it expires')).toBeTruthy();
    expect(barText()).toBe(`${copy.helper}Find another match`);
    expect(screen.getByRole('link', { name: 'Find another match' }).getAttribute('href')).toBe(
      '/matches'
    );
    // No way to take the request back, and nothing about joining or the terms of a yes.
    expect(screen.queryByRole('button', { name: /request|join|leave|cancel/i })).toBeNull();
    expect(screen.queryByRole('region', { name: en.matches.detail.details.title })).toBeNull();
    expect(screen.queryByText(en.matches.detail.yourPlace)).toBeNull();
  });

  it("gives the deadline on the match's clock", () => {
    page(asked, { timezone: 'Asia/Tokyo' });
    expect(screen.getByText('An answer by Sun 7:30 AM, or it expires')).toBeTruthy();
  });

  it('dates a deadline more than a week away', () => {
    page(asked, {
      starts_at: '2030-05-21T10:00:00.000Z',
      registration_cutoff_at: '2030-05-20T22:30:00.000Z'
    });
    expect(screen.getByText('An answer by May 20 10:30 PM, or it expires')).toBeTruthy();
  });

  it('names the organizer in general when there is no name', () => {
    page(asked, { creator_name: null });
    expect(screen.getByText(copy.sentUnnamed)).toBeTruthy();
  });

  it('draws no claim when a yes means the reserve queue', () => {
    // Under a maximum of 7 a second group can never fill.
    page(asked, { maximum_registrations: 7 });
    expect(screen.getByText(copy.insightReserve)).toBeTruthy();
    expect(screen.queryByText(copy.claim)).toBeNull();
    expect(screen.queryByText(copy.insight)).toBeNull();
  });

  it('says the limit is reached when a yes is not possible', () => {
    page(asked, { maximum_registrations: 6, registration_open: false });
    expect(screen.getByText(en.matches.detail.action.limit)).toBeTruthy();
    expect(screen.queryByText(copy.claim)).toBeNull();
    expect(screen.queryByText(copy.insightReserve)).toBeNull();
  });

  it('tells the player once the request has ended without an answer', () => {
    const view = page(asked);
    view.refresh(asked, shut);
    expect(cardTitle()?.textContent).toBe(card.expiredTitle);
    expect(screen.queryByText(copy.pill)).toBeNull();
    expect(screen.queryByText(copy.helper)).toBeNull();
    expect(announced()).toBe(`${card.expiredTitle}. ${card.expiredBody}`);
  });
});

describe('match registration styles', () => {
  it('uses design tokens, 44px touch targets and no literal colour or pixel values', () => {
    const styles = readFileSync('src/features/matches/match-registration.styles.ts', 'utf8');
    expect(styles).toContain('var(--color-');
    expect(styles).toContain('var(--space-');
    expect(styles).toContain('calc(var(--space-40) + var(--space-4))');
    expect(styles).not.toMatch(/#[0-9a-f]{3,8}|\b\d+px\b/i);
    expect(styles).not.toContain('text-transform');
    expect(styles).not.toContain('textTransform');
  });
});
