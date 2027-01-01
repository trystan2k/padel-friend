/** @vitest-environment jsdom */
import * as stylex from '@stylexjs/stylex';
import { controlStyles } from '../src/components/ui/control.styles';
import { styles as statStyles } from '../src/components/ui/StatStrip/stat-strip.styles';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ComponentProps } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n, type Locale } from '../src/i18n/config';
import type { MatchEventDetail } from '../src/features/matches/match-contracts';
import type { MatchInvitation } from '../src/features/matches/match-invitation-model';
import type {
  MatchRosterEntry,
  MyMatchRegistration
} from '../src/features/matches/match-registration-model';
import en from '../src/locales/en/translation.json';
import { makeMatchDetail } from './helpers/match-fixtures';
import { makeMatchManagement } from './helpers/match-management-capabilities';

const mocks = vi.hoisted(() => ({
  respond: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>()
}));
vi.mock('../src/features/matches/match-invitation.functions', () => ({
  respondMatchEventInvitation: mocks.respond
}));
vi.mock('../src/features/matches/match-registration.functions', () => ({
  submitMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getMyMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: mocks.invalidate }),
  Link: ({
    children,
    to,
    params: _params,
    hash: _hash,
    search: _search,
    ...props
  }: ComponentProps<'a'> & { to: string; params?: unknown; hash?: string; search?: unknown }) => (
    <a href={to} {...props}>
      {children}
    </a>
  )
}));

import { MatchDetailPage } from '../src/features/matches/MatchDetailPage';

const ID = '00000000-0000-4000-8000-000000000001';
const ANSWERED = '2030-01-01T09:00:00.000Z';
const copy = en.matches.invitations;

/** Three players wait for a fourth; the clock is Tuesday, registration closes on Wednesday. */
function match(extra: Partial<MatchEventDetail> = {}): MatchEventDetail {
  return makeMatchDetail({
    event_id: ID,
    timezone: 'UTC',
    as_of: '2030-01-01T10:00:00.000Z',
    registration_cutoff_at: '2030-01-02T14:00:00.000Z',
    starts_at: '2030-01-02T20:00:00.000Z',
    event_type: 'friendly',
    visibility: 'community_open',
    competition_status: null,
    league_name: null,
    accepted_count: 3,
    playing_count: 0,
    reserve_count: 3,
    reserve_not_playing_count: 0,
    group_count: 0,
    more_needed: 1,
    maximum_registrations: 8,
    registration_open: true,
    caller_eligibility: 'member',
    caller_requires_approval: false,
    caller_is_invited: true,
    caller_badge: null,
    restriction_enabled: false,
    min_level: null,
    max_level: null,
    is_past: false,
    ...extra
  });
}

const full = {
  accepted_count: 4,
  playing_count: 4,
  reserve_count: 0,
  group_count: 1,
  maximum_registrations: 4,
  registration_open: false
} as const;

function rosterOf(event: MatchEventDetail, level: number | null = 3.5): MatchRosterEntry[] {
  return Array.from({ length: event.playing_count + event.reserve_count }, (_, index) => {
    const plays = index < event.playing_count;
    return {
      display_name: `Player${index + 1} Surname`,
      display_level: level,
      is_provisional: false,
      participation: plays ? 'playing' : 'reserve',
      group_number: plays ? Math.floor(index / 4) + 1 : null,
      reserve_position: plays ? null : index - event.playing_count + 1,
      registration_source: 'member',
      accepted_order: index + 1
    };
  });
}

const invitation = (extra: Partial<MatchInvitation> = {}): MatchInvitation => ({
  invitation_id: ID,
  status: 'pending',
  effective_status: 'pending',
  expires_at: '2030-01-02T14:00:00.000Z',
  responded_at: null,
  inviter_name: 'Pedro Lopes',
  ...extra
});
const answered = (status: 'accepted' | 'declined' | 'cancelled') =>
  invitation({ status, effective_status: status, responded_at: ANSWERED });
const expired = invitation({ effective_status: 'expired' });

const none: MyMatchRegistration = { state: 'none' };
const accepted = (
  extra: Partial<Extract<MyMatchRegistration, { state: 'accepted' }>> = {}
): MyMatchRegistration => ({
  state: 'accepted',
  event_id: ID,
  participation: 'reserve',
  accepted_order: 4,
  position: 4,
  registration_source: 'member',
  attempt_id: ID,
  requested_at: ANSWERED,
  approved_at: null,
  accepted_at: ANSWERED,
  ...extra
});

type Props = Partial<ComponentProps<typeof MatchDetailPage>> & {
  event: MatchEventDetail;
};

/** What the next read of the page returns. */
let reread: Props | null = null;
let show: ((props: Props) => void) | null = null;

function Page({ initial }: { initial: Props }) {
  const [props, setProps] = useState(initial);
  useEffect(() => {
    show = setProps;
  }, []);
  return (
    <MatchDetailPage
      registration={none}
      callerLevel={3.5}
      management={makeMatchManagement()}
      roster={rosterOf(props.event)}
      invitation={invitation()}
      {...props}
    />
  );
}

function mount(props: Partial<Props> = {}, locale: Locale = 'en') {
  const i18n = createI18n(locale);
  render(
    <I18nextProvider i18n={i18n}>
      <Page initial={{ event: match(), ...props }} />
    </I18nextProvider>
  );
  return i18n;
}

const expectFocusRing = (node: HTMLElement) => {
  const ring = stylex.props(controlStyles.focusRing).className!.split(' ');
  expect([...node.classList]).toEqual(expect.arrayContaining(ring));
};
const line = () => screen.getByRole('region', { name: copy.title });
const bar = () => document.querySelector<HTMLElement>('[data-match-action-bar]');
const controls = () =>
  [...(bar()?.querySelectorAll('button, a') ?? [])].map((node) => node.textContent);
const button = (name: string) => screen.getByRole('button', { name });

afterEach(() => {
  cleanup();
  reread = null;
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});
beforeEach(() => {
  vi.resetAllMocks();
  mocks.invalidate.mockImplementation(async () => {
    if (reread) show?.(reread);
  });
});

describe('an invitation to answer', () => {
  it('says who invited, what a yes gives and until when, and nothing about the venue', () => {
    mount();
    expect(screen.getByText(copy.barTitle)).toBeTruthy();
    expect(screen.getByText(copy.pill.invited)).toBeTruthy();
    expect(line().textContent).toContain('Pedro invited you');
    expect(line().textContent).toContain(copy.place.lastPlace);
    expect(screen.getByText('With you, the group averages 3.50')).toBeTruthy();
    expect(screen.getAllByText(en.matches.detail.yourPlace).length).toBeGreaterThan(0);
    expect(screen.getByText(en.matches.detail.facts.closes_tomorrow)).toBeTruthy();
    expect(bar()!.textContent).toContain(copy.holdNone);
    expect(controls()).toEqual([copy.accept, copy.declineShort]);
    expect(screen.queryByRole('button', { name: en.matches.detail.share })).toBeNull();
    expect(screen.queryByRole('link', { name: /court location/i })).toBeNull();
    expect(screen.queryByText(en.matches.detail.details.title)).toBeNull();
    expect(screen.queryByRole('link', { name: en.matches.detail.allPlayers })).toBeNull();
  });

  it.each([
    ['one of the places left', { accepted_count: 1, reserve_count: 1 }, copy.place.onePlace],
    [
      'the start of the next group',
      { accepted_count: 4, playing_count: 4, reserve_count: 0, group_count: 1 },
      'You start Group 2'
    ],
    [
      'a reserve place',
      {
        accepted_count: 5,
        playing_count: 4,
        reserve_count: 1,
        group_count: 1,
        maximum_registrations: 6
      },
      "You'd be reserve 2"
    ]
  ])('tells %s', (_case, extra, place) => {
    mount({ event: match(extra) });
    expect(line().textContent).toContain(place);
  });

  it('names nobody without an inviter, and no average while a level is missing', () => {
    const event = match();
    mount({ event, roster: rosterOf(event, null), invitation: invitation({ inviter_name: null }) });
    expect(line().textContent).toContain(copy.invitedUnnamed);
    expect(screen.queryByText(/averages|Group average/)).toBeNull();
    cleanup();
    mount({ callerLevel: null });
    expect(screen.queryByText(/averages|Group average/)).toBeNull();
  });

  it('keeps only Decline while the match is full, and says when a yes works again', () => {
    mount({ event: match(full) });
    expect(line().textContent).toContain(copy.place.full);
    expect(screen.getByText('Group average 3.50')).toBeTruthy();
    expect(bar()!.textContent).toContain('You can accept if a place opens before Wed 2:00 PM.');
    expect(screen.getByText(en.matches.detail.facts.closes_tomorrow)).toBeTruthy();
    expect(controls()).toEqual([copy.declineShort]);
  });

  it('says why a ranked match can not be accepted', () => {
    mount({ event: match({ caller_eligibility: 'ranked_members_only' }) });
    expect(line().textContent).toContain(copy.errors.rankedMembersOnly);
    expect(screen.queryByText(en.matches.detail.yourPlace)).toBeNull();
    expect(controls()).toEqual([copy.declineShort]);
  });

  it('warns that a decline is final in an invite-only match', () => {
    mount({ event: match({ visibility: 'invite_only' }) });
    expect(bar()!.textContent).toContain(copy.holdNoneFinal);
    cleanup();
    mount({ event: match({ visibility: 'invite_only', ...full }) });
    expect(bar()!.textContent).toContain(copy.declineFinal);
  });

  it('promises no place while the organizer has to approve', () => {
    mount({ event: match({ caller_requires_approval: true }) });
    expect(line().textContent).toContain('If approved, you fill the last place');
    expect(line().textContent).not.toContain(copy.place.lastPlace);
    expect(bar()!.textContent).toContain(en.matches.detail.action.noPlaceHeld);
    expect(bar()!.textContent).not.toContain('until you accept');
    expect(screen.getByText(en.matchRegistration.waiting.claim)).toBeTruthy();
    expect(screen.queryByText(en.matches.detail.yourPlace)).toBeNull();
    cleanup();
    mount({ event: match({ caller_requires_approval: true, visibility: 'invite_only' }) });
    expect(bar()!.textContent).toContain(
      `${en.matches.detail.action.noPlaceHeld} ${copy.declineFinal}`
    );
  });

  it('breaks a far closing date only between the date and the time', () => {
    mount({ event: match({ registration_cutoff_at: '2030-01-31T14:00:00.000Z' }) });
    const value = screen.getByText(en.matches.detail.facts.closes).nextElementSibling!;
    expect(value.textContent).toBe('Jan\u00a031 2:00\u00a0PM');
  });

  it.each(['EUR', 'BRL'] as const)('never breaks inside a price (%s)', (currency) => {
    const i18n = mount({ event: match({ price_minor: 12550, currency }) }, 'pt-BR');
    const value = screen.getByText(i18n.t('matches.detail.facts.perPlayer')).nextElementSibling!;
    const unbroken = stylex.props(statStyles.unbroken).className!.split(' ');
    expect([...value.classList]).toEqual(expect.arrayContaining(unbroken));
  });

  it('reads as expired once registration has closed', () => {
    mount({ event: match({ as_of: '2030-01-02T14:00:00.000Z', registration_open: false }) });
    expect(line().textContent).toContain(copy.youExpired);
    expect(controls()).toEqual([en.matches.detail.action.findAnother]);
  });
});

describe('after a yes', () => {
  const taken = { accepted_count: 4, reserve_count: 4 } as const;

  it('says "You\'re in" with a complete group, with the way to leave and Share on top', () => {
    mount({
      event: match({ ...taken, playing_count: 4, reserve_count: 0, group_count: 1 }),
      registration: accepted({ participation: 'playing' }),
      invitation: answered('accepted')
    });
    expect(screen.getByText(copy.pill.in)).toBeTruthy();
    expect(line().textContent).toContain(`You accepted Pedro's invitation`);
    expect(line().textContent).toContain(copy.confirmed);
    // Frame c27ucrt: the group the player just joined reads "Full".
    expect(screen.getByText(en.matches.seats.full)).toBeTruthy();
    expectFocusRing(document.getElementById('match-invitation-status')!);
    // Frame c27ucrt.
    expect(screen.getByText('Leave before Wed 2:00 PM and someone else can play.')).toBeTruthy();
    expect(button(en.matches.management.leave)).toBeTruthy();
    expect(button(en.matches.detail.share)).toBeTruthy();
    expect(bar()).toBeNull();
    expect(screen.queryByRole('link', { name: en.matchRegistration.place.seeGroup })).toBeNull();
    expect(screen.queryByRole('link', { name: /court location/i })).toBeNull();
  });

  it('counts the missing players of a filling group, and confirms nothing', () => {
    mount({
      event: match({ accepted_count: 2, reserve_count: 2 }),
      registration: accepted({ accepted_order: 2, position: 2 }),
      invitation: answered('accepted')
    });
    expect(line().textContent).toContain('2 more players and the group is set');
    // Frame CUYgo: no group plays yet, so leaving frees a place rather than a game.
    expect(
      screen.getByText('Leave before Wed 2:00 PM and someone else can take your place.')
    ).toBeTruthy();
    expect(screen.getByText('Needs 2 more')).toBeTruthy();
    expect(screen.queryByText(copy.confirmed)).toBeNull();
    expect(screen.queryByText(copy.pill.in)).toBeNull();
    expect(button(en.matches.management.leave)).toBeTruthy();
  });

  it('shows the waiting screen while the organizer decides', () => {
    mount({
      registration: {
        state: 'pending',
        event_id: ID,
        registration_source: 'guest',
        requested_at: ANSWERED
      },
      invitation: answered('accepted')
    });
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByText(copy.organizerDecides)).toBeTruthy();
    expectFocusRing(screen.getByText(copy.organizerDecides));
    expect(screen.getByText(en.matchRegistration.waiting.pill)).toBeTruthy();
    expect(screen.queryByText(copy.pill.in)).toBeNull();
    expect(screen.queryByText(copy.confirmed)).toBeNull();
  });

  const reserve = match({
    accepted_count: 6,
    playing_count: 4,
    reserve_count: 2,
    group_count: 1,
    maximum_registrations: 6
  });
  it.each<[string, Partial<Props>, string | null]>([
    [
      'a reserve place',
      { event: reserve, registration: accepted({ accepted_order: 6, position: 6 }) },
      "You're reserve 2"
    ],
    [
      'an approval',
      {
        event: match({ accepted_count: 4, playing_count: 4, reserve_count: 0, group_count: 1 }),
        registration: accepted({ participation: 'playing', approved_at: ANSWERED })
      },
      "Approved: you're in Group 1"
    ],
    [
      'a change to confirm again',
      {
        registration: {
          state: 'reconfirmation_required',
          event_id: ID,
          attempt_id: ID,
          registration_source: 'member',
          accepted_order: 4,
          accepted_at: ANSWERED,
          required_generation: 2,
          confirmed_generation: 1,
          registration_cutoff_at: '2030-01-02T14:00:00.000Z'
        }
      },
      en.matches.reconfirmation.requiredBadge
    ],
    [
      'a place taken after leaving and joining again',
      { registration: accepted({ requested_at: '2030-01-01T09:30:00.000Z' }) },
      null
    ],
    [
      'a place left',
      {
        registration: {
          state: 'withdrawn',
          event_id: ID,
          attempt_id: ID,
          registration_source: 'member',
          accepted_order: 4,
          accepted_at: ANSWERED,
          left_at: ANSWERED,
          removal_reason: null
        }
      },
      en.matchRegistration.place.leftTitle
    ]
  ])('uses the usual page for %s', (_case, props, heading) => {
    mount({ ...props, invitation: answered('accepted') });
    expect(screen.queryByRole('region', { name: copy.title })).toBeNull();
    expect(screen.queryByText(copy.pill.in)).toBeNull();
    expect(screen.queryByText(copy.confirmed)).toBeNull();
    // A place with nothing new to say has no card.
    expect(
      heading === null || screen.queryByRole('heading', { name: new RegExp(heading) }) !== null
    ).toBe(true);
  });
});

describe('after a decline or an expiry', () => {
  const declined = { invitation: answered('declined') };

  it('offers to join while the server would accept it', () => {
    mount(declined);
    expect(screen.getByText(copy.pill.declined)).toBeTruthy();
    expect(line().textContent).toContain(copy.youDeclined);
    expect(line().textContent).toContain('You can still join before Wed 2:00 PM');
    expect(screen.getByText(copy.waiting.three)).toBeTruthy();
    expect(screen.queryByText(en.matches.detail.yourPlace)).toBeNull();
    expect(bar()!.textContent).toContain(copy.stillFree);
    expect(controls()).toEqual([en.matchRegistration.join.button]);
    expect(button(en.matches.detail.share)).toBeTruthy();
  });

  it('asks for a place when the organizer has to approve', () => {
    mount({ ...declined, event: match({ caller_requires_approval: true }) });
    expect(controls()).toEqual([en.matchRegistration.join.requestButton]);
    expect(screen.queryByText(copy.stillFree)).toBeNull();
  });

  it('does not call a reserve place free', () => {
    mount({
      ...declined,
      event: match({
        accepted_count: 4,
        playing_count: 4,
        reserve_count: 0,
        group_count: 1,
        maximum_registrations: 6
      })
    });
    expect(screen.queryByText(copy.stillFree)).toBeNull();
    expect(controls()).toEqual([en.matches.detail.action.joinReserve]);
  });

  it.each([
    ['the match is invite-only', { visibility: 'invite_only' as const }],
    [
      'the match is invite-only and ranked',
      { visibility: 'invite_only' as const, caller_eligibility: 'ranked_members_only' as const }
    ],
    ['the match is full', full]
  ])('offers no Join when %s', (_case, extra) => {
    mount({ ...declined, event: match(extra) });
    expect(line().textContent).toContain(copy.youDeclined);
    expect(line().textContent).not.toContain('You can still join');
    expect(controls()).toEqual([en.matches.detail.action.findAnother]);
  });

  it('says that groups are final once an expired invitation and registration are closed', () => {
    mount({
      invitation: expired,
      event: match({ ...full, as_of: '2030-01-02T15:00:00.000Z' })
    });
    expect(screen.getByText(en.matches.detail.pill.closed)).toBeTruthy();
    expect(screen.getByText(en.matches.detail.facts.closed)).toBeTruthy();
    expect(screen.getByText('Wed 2:00 PM')).toBeTruthy();
    expect(line().textContent).toContain(copy.closedBeforeAnswer);
    expect(screen.getByText('Group average 3.50')).toBeTruthy();
    expect(bar()!.textContent).toContain(en.matches.detail.groupsFinal);
    expect(controls()).toEqual([en.matches.detail.action.findAnother]);
    expect(screen.queryByRole('button', { name: en.matches.detail.share })).toBeNull();
  });

  it('shows a cancelled invitation and otherwise the page of any visitor', () => {
    mount({ invitation: answered('cancelled') });
    expect(line().textContent).toContain(copy.cancelled);
    expect(controls()).toEqual([en.matchRegistration.join.button]);
    expect(screen.getByRole('link', { name: /court location/i })).toBeTruthy();
  });
});

describe('answering', () => {
  const result = (status: 'accepted' | 'declined' | 'expired', lifecycle = 'accepted') => ({
    status,
    event_id: ID,
    invitation_id: ID,
    replayed: false,
    registration: status === 'accepted' ? { lifecycle } : null
  });
  const status = () => document.getElementById('match-invitation-status');

  it('disables both buttons while saving and keeps focus, then announces and moves to the result', async () => {
    let answer!: (value: unknown) => void;
    mocks.respond.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    mount();
    reread = { event: match(), invitation: answered('declined') };
    await userEvent.click(button(copy.declineShort));
    expect(button(copy.accept).getAttribute('aria-disabled')).toBe('true');
    expect(button(copy.declineShort).getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button(copy.declineShort));
    expect(screen.queryByText(copy.youDeclined)).toBeNull();
    answer(result('declined'));
    await waitFor(() => expect(document.activeElement).toBe(status()));
    expect(status()!.textContent).toBe(copy.youDeclined);
    expect(
      screen.getByText('You declined the invitation. You can still join before Wed 2:00 PM')
    ).toBeTruthy();
    expect(mocks.respond).toHaveBeenCalledWith({
      data: { event_id: ID, invitation_id: ID, response: 'decline' }
    });
  });

  it('moves to the place the server gave', async () => {
    mocks.respond.mockResolvedValue(result('accepted'));
    mount();
    reread = {
      event: match({ accepted_count: 4, playing_count: 4, reserve_count: 0, group_count: 1 }),
      registration: accepted({ participation: 'playing' }),
      invitation: answered('accepted')
    };
    await userEvent.click(button(copy.accept));
    await waitFor(() => expect(document.activeElement).toBe(status()));
    expect(status()!.textContent).toBe(`You accepted Pedro's invitation`);
  });

  it.each([
    ['accepted', 'accepted', copy.accepted],
    ['accepted', 'pending', copy.organizerDecides]
  ] as const)(
    'keeps the %s answer when the page can not be read again (%s)',
    async (state, lifecycle, said) => {
      mocks.respond.mockResolvedValue(result(state, lifecycle));
      mount();
      mocks.invalidate.mockRejectedValue(new TypeError('Failed to fetch'));
      await userEvent.click(button(copy.accept));
      expect(await screen.findByText(said)).toBeTruthy();
      expect(controls()).toEqual([en.matches.detail.action.findAnother]);
    }
  );

  it('says nothing of its own while the page is still being read again', async () => {
    mocks.respond.mockResolvedValue(result('accepted'));
    mount();
    let read!: () => void;
    mocks.invalidate.mockReturnValue(new Promise<void>((resolve) => (read = resolve)));
    await userEvent.click(button(copy.accept));
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalled());
    expect(screen.queryByText(copy.accepted)).toBeNull();
    read();
  });

  it.each(['declined', 'expired'] as const)(
    'shows a %s answer also without a new read',
    async (state) => {
      mocks.respond.mockResolvedValue(result(state));
      mount();
      await userEvent.click(button(copy.declineShort));
      await waitFor(() =>
        expect(line().textContent).toContain(
          state === 'declined' ? copy.youDeclined : copy.youExpired
        )
      );
    }
  );

  it('keeps the buttons and says why when the last place went to somebody else', async () => {
    mocks.respond.mockResolvedValue({ status: 'error', code: 'full' });
    mount();
    reread = { event: match(full) };
    await userEvent.click(button(copy.accept));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', copy.errors.full);
    expect(controls()).toEqual([copy.declineShort]);
  });

  it('sends nothing offline, and never repeats an answer whose outcome is unknown', async () => {
    mount();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    await userEvent.click(button(copy.accept));
    expect(within(bar()!).getByRole('alert').textContent).toBe(en.pwa.offline.unsent);
    expect(mocks.respond).not.toHaveBeenCalled();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    mocks.respond.mockRejectedValue(new TypeError('Failed to fetch'));
    await userEvent.click(button(copy.accept));
    await waitFor(() =>
      expect(within(bar()!).getByRole('alert').textContent).toBe(en.pwa.offline.unconfirmed)
    );
    window.dispatchEvent(new Event('online'));
    // The outcome is unknown: the match is read again, the answer is not sent again.
    expect(mocks.respond).toHaveBeenCalledOnce();
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it.each(['pt-BR', 'es'] as const)('has every text in %s', (locale) => {
    const i18n = mount({}, locale);
    expect(
      screen.getByRole('region', { name: i18n.t('matches.invitations.title') }).textContent
    ).toContain(i18n.t('matches.invitations.place.lastPlace'));
    expect(controls()).toEqual([
      i18n.t('matches.invitations.accept'),
      i18n.t('matches.invitations.declineShort')
    ]);
  });
});
