/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import * as stylex from '@stylexjs/stylex';
import { matchRegistrationStyles as registrationStyles } from '../src/features/matches/match-registration.styles';
import type { Locale } from '../src/i18n/config';
import type { MyMatchRegistration } from '../src/features/matches/match-registration-model';
import en from '../src/locales/en/translation.json';
import pt from '../src/locales/pt-BR/translation.json';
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

import {
  MatchRegistrationPanel,
  matchRegistrationAction
} from '../src/features/matches/MatchRegistrationPanel';
import type { MatchEventCard } from '../src/features/matches/match-contracts';
import { makeMatchCard } from './helpers/match-fixtures';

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
  callerLevel: number | null = 3.82,
  unavailable?: 'closed'
) {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <MatchRegistrationPanel
        unavailable={unavailable}
        event={eventValue}
        registration={registration}
        callerLevel={callerLevel}
      />
    </I18nextProvider>
  );
}

function mountPending(eventValue: MatchEventCard, invitationPending: boolean) {
  return render(
    <I18nextProvider i18n={createI18n('en')}>
      <MatchRegistrationPanel
        event={eventValue}
        registration={none}
        callerLevel={3.82}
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

  it.each(['en', 'pt-BR', 'es'] as const)(
    'keeps organizer-only ownership distinct from a reserved place in %s',
    (locale) => {
      const i18n = createI18n(locale);
      render(
        <I18nextProvider i18n={i18n}>
          <MatchRegistrationPanel
            event={event()}
            isOrganizer
            registration={{
              state: 'withdrawn',
              event_id: EVENT_ID,
              attempt_id: EVENT_ID,
              accepted_order: 1,
              accepted_at: '2026-10-18T09:00:00Z',
              left_at: '2026-10-18T10:00:00Z',
              removal_reason: null,
              registration_source: 'creator'
            }}
          />
        </I18nextProvider>
      );
      const badge = screen.getByText(i18n.t('matchRegistration.place.organizerBadge'));
      expect(badge.parentElement?.className).toBe(
        stylex.props(registrationStyles.badgeRow).className
      );
      expect(badge.className).toBe(
        stylex.props(registrationStyles.placeBadge, registrationStyles.organizerBadge).className
      );
      expect(screen.getByText(i18n.t('matchRegistration.place.organizerCopy'))).toBeTruthy();
      expect(
        screen.queryByRole('region', { name: i18n.t('matchRegistration.aria.roster') })
      ).toBeNull();
      expect(
        screen.getByRole('button', { name: i18n.t('matches.management.reenter') })
      ).toBeTruthy();
    }
  );

  it('keeps the open-community place card to one copy line and join action', () => {
    mount(event(), none);
    expect(screen.getByText(en.matchRegistration.place.openCopy)).toBeTruthy();
    expect(screen.getByRole('button', { name: en.matchRegistration.join.button })).toBeTruthy();
    expect(screen.queryByText(en.matchRegistration.join.note)).toBeNull();
  });

  it.each([rejected, expired])(
    'offers an immediate open-community join after a terminal invitation/request',
    async (registration) => {
      mocks.submit.mockResolvedValue({ status: 'accepted', registration: accepted() });
      mount(event(), registration);
      expect(screen.getByText(en.matchRegistration.place.openCopy)).toBeTruthy();
      await userEvent.click(screen.getByRole('button', { name: en.matchRegistration.join.button }));
      await waitFor(() =>
        expect(mocks.submit).toHaveBeenCalledWith({ data: { event_id: EVENT_ID } })
      );
      expect(mocks.invalidate).toHaveBeenCalled();
    }
  );

  it('keeps the closed-registration roster summary for nonparticipants when management closes', () => {
    mount(
      event({
        registration_open: false,
        registration_cutoff_at: new Date(Date.now() - 1000).toISOString(),
        reserve_count: 0,
        reserve_not_playing_count: 1
      }),
      none,
      'en',
      null,
      'closed'
    );
    expect(screen.getAllByText(en.matchRegistration.closed.badge)).toHaveLength(1);
    expect(screen.getByText(en.matchRegistration.closed.badge).parentElement?.className).toBe(
      stylex.props(registrationStyles.badgeRow).className
    );
    expect(screen.getByText(/4 playing · 1 reserve not playing/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it.each(['en', 'pt-BR', 'es'] as const)(
    'preserves the authoritative Playing badge after cutoff in %s',
    (locale) => {
      const i18n = createI18n(locale);
      mount(
        event({
          registration_open: false,
          registration_cutoff_at: new Date(Date.now() - 1000).toISOString()
        }),
        accepted({ position: 2, approved_at: null }),
        locale,
        null,
        'closed'
      );
      expect(
        screen.getByText(i18n.t('matchRegistration.request.joinedPlayingBadge', { group: 1 }))
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: i18n.t('matches.management.leave') })).toBeNull();
    }
  );

  it.each(['en', 'pt-BR', 'es'] as const)(
    'explains reconfirmation exclusion without a stale Playing badge in %s',
    (locale) => {
      const i18n = createI18n(locale);
      mount(
        event({
          registration_open: false,
          registration_cutoff_at: new Date(Date.now() - 1000).toISOString()
        }),
        {
          state: 'reconfirmation_excluded',
          event_id: EVENT_ID,
          registration_source: 'member',
          resolved_at: new Date().toISOString()
        },
        locale,
        null,
        'closed'
      );
      expect(screen.getByRole('status').textContent).toContain(
        i18n.t('matches.reconfirmation.excluded')
      );
      expect(screen.queryByText(i18n.t('matchRegistration.badges.playing'))).toBeNull();
      expect(screen.queryByRole('button')).toBeNull();
    }
  );

  it('renders the direct-join CTA with capacity and level range without redundant helper copy', () => {
    mount(event(), none);
    expect(
      screen.getByRole('heading', { name: en.matchRegistration.join.sectionTitle })
    ).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.place.openCopy)).toBeTruthy();
    expect(screen.getByRole('button', { name: en.matchRegistration.join.button })).toBeTruthy();
    expect(screen.getByText('2 of 8 places left')).toBeTruthy();
    expect(screen.getByText('Level range 2.5–5 · You: 3.82')).toBeTruthy();
    expect(screen.queryByText(en.matchRegistration.join.note)).toBeNull();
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

  it('renders the request CTA for an out-of-range caller and announces the pending request', async () => {
    mocks.submit.mockResolvedValue({ status: 'pending', registration: pending });
    mount(event({ caller_eligibility: 'out_of_range', caller_requires_approval: true }), none);
    expect(screen.getByText(en.matches.detail.outOfRangeApprovalRequired)).toBeTruthy();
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
    expect(screen.getByText(en.matches.detail.outOfRangeApprovalRequired)).toBeTruthy();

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

  it('renders the full capacity state as its own explicit blocked state', () => {
    mount(
      event({
        accepted_count: 8,
        playing_count: 8,
        reserve_count: 0,
        maximum_registrations: 8,
        registration_open: false
      }),
      none
    );
    expect(screen.getAllByText(en.matchRegistration.full.badge).length).toBeGreaterThan(0);
    expect(screen.getByText('8 of 8 places taken.')).toBeTruthy();
    expect(
      screen.getByText(en.matchRegistration.full.copy.replace('{{maximum}}', '8'))
    ).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.full.note)).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: en.matchRegistration.full.button })
        .hasAttribute('disabled')
    ).toBe(true);
  });

  it('renders the closed state with the reserve-not-playing split as a distinct state', () => {
    mount(
      event({
        registration_cutoff_at: '2026-10-01T10:30:00.000Z',
        accepted_count: 9,
        playing_count: 8,
        reserve_count: 0,
        reserve_not_playing_count: 1,
        maximum_registrations: null,
        registration_open: false
      }),
      none
    );
    expect(screen.getAllByText(en.matchRegistration.closed.badge).length).toBeGreaterThan(0);
    expect(screen.getByText(/8 playing · 1 reserve not playing/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(en.matchRegistration.place.closedNote)).toBeTruthy();
  });

  it('renders the pending requester state with its meta and view link', () => {
    mount(event(), pending);
    expect(screen.getByRole('heading', { name: en.matchRegistration.place.title })).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.request.pendingBadge)).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.request.pendingCopy)).toBeTruthy();
    expect(screen.getByText(/Requested .+ \u00b7 no place reserved yet/)).toBeTruthy();
    expect(screen.getByRole('link', { name: en.matchRegistration.request.viewMatch })).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.request.note)).toBeTruthy();
  });

  it('renders an approved playing state with the group badge and safe roster', () => {
    mount(event(), accepted({ accepted_order: 6, position: 6 }));
    expect(
      screen.getByText(en.matchRegistration.request.joinedPlayingBadge.replace('{{group}}', '2'))
    ).toBeTruthy();
    expect(
      screen.getByText(/Approved at .+ \u00b7 your queue position started then\./)
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: en.matchRegistration.aria.roster })).toBeTruthy();
    expect(
      screen.getByText(en.matchRegistration.roster.groupTitle.replace('{{group}}', '2'))
    ).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.roster.you)).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.badges.playing)).toBeTruthy();
  });

  const queueEvent = () =>
    event({ accepted_count: 7, playing_count: 4, reserve_count: 3, maximum_registrations: 7 });

  it.each([
    ['member', en.matchRegistration.request.joinedFillingBadge],
    ['creator', en.matchRegistration.request.createdFillingBadge]
  ] as const)('tells a waiting %s that their group is filling', (registration_source, badge) => {
    mount(
      event({ accepted_count: 7, playing_count: 4, reserve_count: 3 }),
      accepted({ participation: 'reserve', accepted_order: 7, position: 7, registration_source })
    );
    expect(screen.getByText(badge)).toBeTruthy();
    expect(screen.getByText(en.matches.detail.fillingNotice)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Group 2 · filling' })).toBeTruthy();
    expect(screen.queryByText(/Reserve #|Reserve queue/)).toBeNull();
    expect(screen.queryByText(en.matchRegistration.roster.orderNote)).toBeNull();
  });

  it('renders an approved reserve state with FIFO position and the reserve queue section', () => {
    mount(queueEvent(), accepted({ participation: 'reserve', accepted_order: 7, position: 7 }));
    expect(
      screen.getByText(en.matchRegistration.request.joinedReserveBadge.replace('{{position}}', '3'))
    ).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.roster.reserveTitle)).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.roster.orderNote)).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.badges.reserve)).toBeTruthy();
  });

  it('renders a direct acceptance without approval wording or a missing timestamp', () => {
    // A direct join has no organizer decision, so approved_at is null.
    mount(event(), accepted({ accepted_order: 6, approved_at: null }));
    expect(
      screen.getByText(en.matchRegistration.request.joinedPlayingBadge.replace('{{group}}', '2'))
    ).toBeTruthy();
    expect(screen.getByText(/Joined at .+ · your place was confirmed instantly\./)).toBeTruthy();
    expect(
      screen.queryByText(
        en.matchRegistration.request.approvedPlayingBadge.replace('{{group}}', '2')
      )
    ).toBeNull();
    expect(screen.queryByText(/Approved at/)).toBeNull();
  });

  it('renders a direct reserve acceptance without approval wording', () => {
    mount(
      queueEvent(),
      accepted({ participation: 'reserve', accepted_order: 7, position: 7, approved_at: null })
    );
    expect(
      screen.getByText(en.matchRegistration.request.joinedReserveBadge.replace('{{position}}', '3'))
    ).toBeTruthy();
    expect(
      screen.queryByText(
        en.matchRegistration.request.approvedReserveBadge.replace('{{position}}', '3')
      )
    ).toBeNull();
    expect(screen.queryByText(/Approved at/)).toBeNull();
  });

  it("renders the creator's own slot distinctly from an approval", () => {
    mount(event(), accepted({ registration_source: 'creator', approved_at: null }));
    expect(
      screen.getByText(en.matchRegistration.request.createdPlayingBadge.replace('{{group}}', '2'))
    ).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.place.creatorCopy)).toBeTruthy();
    expect(screen.queryByText(/Approved at/)).toBeNull();
    expect(
      screen.queryByText(
        en.matchRegistration.request.approvedPlayingBadge.replace('{{group}}', '2')
      )
    ).toBeNull();
  });

  it('renders a reserve-not-playing acceptance as a first-class badge', () => {
    mount(
      event({ reserve_not_playing_count: 1, reserve_count: 0, is_past: true }),
      accepted({ participation: 'reserve_not_playing', accepted_order: 9, position: 9 })
    );
    expect(
      screen.getAllByText(en.matchRegistration.badges.reserveNotPlaying).length
    ).toBeGreaterThan(0);
    expect(screen.getByText(en.matchRegistration.roster.notPlayingTitle)).toBeTruthy();
  });

  it('marks a guest source on the caller row and keeps creator distinct from participation', () => {
    const { rerender } = mount(event(), accepted({ registration_source: 'guest' }));
    expect(screen.getByText(en.matchRegistration.badges.guest)).toBeTruthy();
    rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchRegistrationPanel
          event={event()}
          registration={accepted({ registration_source: 'creator' })}
          callerLevel={3.82}
        />
      </I18nextProvider>
    );
    expect(screen.getByText(en.matchRegistration.badges.creator)).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.badges.playing)).toBeTruthy();
  });

  it('offers request-again for a declined request and re-submits through the controller', async () => {
    mocks.submit.mockResolvedValue({ status: 'pending', registration: pending });
    mount(event({ caller_requires_approval: true }), rejected);
    expect(screen.getByText(en.matchRegistration.request.declinedBadge)).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: en.matchRegistration.request.requestAgain }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1));
  });

  it('renders the expired-at-cutoff state without a re-request action', () => {
    mount(event({ registration_cutoff_at: new Date(Date.now() - 1000).toISOString() }), expired);
    expect(screen.getByText(en.matchRegistration.closed.badge)).toBeTruthy();
    expect(screen.getByText(en.matchRegistration.place.closedNote)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(
      screen.queryByRole('button', { name: en.matchRegistration.request.requestAgain })
    ).toBeNull();
  });

  it('localizes the panel copy in pt-BR and es', () => {
    mount(event(), accepted({ accepted_order: 6 }), 'pt-BR');
    expect(
      screen.getByText(pt.matchRegistration.request.joinedPlayingBadge.replace('{{group}}', '2'))
    ).toBeTruthy();
    expect(
      screen.getByText(pt.matchRegistration.roster.groupTitle.replace('{{group}}', '2'))
    ).toBeTruthy();
    cleanup();
    mount(event(), none, 'es');
    expect(screen.getByRole('button', { name: es.matchRegistration.join.button })).toBeTruthy();
    expect(screen.getByText(es.matchRegistration.place.openCopy)).toBeTruthy();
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
    expect(mocks.invalidate).not.toHaveBeenCalled();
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
    expect(screen.getAllByText(en.matchRegistration.closed.badge).length).toBeGreaterThan(0);
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it('exposes focusable controls and a labelled region', () => {
    mount(event(), none);
    const section = screen.getByRole('region', {
      name: en.matchRegistration.join.sectionTitle
    });
    expect(section.getAttribute('aria-labelledby')).toBe('match-registration-heading');
    const button = screen.getByRole('button', { name: en.matchRegistration.join.button });
    button.focus();
    expect(document.activeElement).toBe(button);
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

  it('renders nothing for an invited caller with no registration row', () => {
    // The invitation sentence is owned by the detail page's participation
    // section (matches.detail.invitationInfo); the panel must not repeat it.
    const { container } = mount(
      event({ caller_is_invited: true, visibility: 'invite_only' }),
      none
    );
    expect(container.firstChild).toBeNull();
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
