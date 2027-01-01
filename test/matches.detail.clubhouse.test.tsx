/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readdirSync } from 'node:fs';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { Locale } from '../src/i18n/config';
import type { MyMatchRegistration } from '../src/features/matches/match-registration-model';
import en from '../src/locales/en/translation.json';
import pt from '../src/locales/pt-BR/translation.json';
import es from '../src/locales/es/translation.json';

vi.mock('../src/features/matches/match-registration.functions', () => ({
  submitMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  decideMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getMyMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  listMatchEventRegistrationRequests: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: vi.fn<() => Promise<void>>() }),
  Link: ({
    children,
    to,
    params,
    hash,
    ...props
  }: import('react').ComponentProps<'a'> & {
    to: string;
    params?: { eventId: string };
    hash?: string;
  }) => (
    <a
      href={`${params ? to.replace('$eventId', params.eventId) : to}${hash ? `#${hash}` : ''}`}
      {...props}
    >
      {children}
    </a>
  )
}));

import { MatchDetailPage } from '../src/features/matches/MatchDetailPage';
import type { MatchCommunity } from '../src/features/matches/MatchCommunityJoin';
import type { MatchRosterEntry } from '../src/features/matches/match-registration-model';
import type { MatchEventDetail } from '../src/features/matches/match-contracts';
import { MatchStatusBanner } from '../src/features/matches/MatchStatusBanner';
import { makeMatchDetail } from './helpers/match-fixtures';
import { makeMatchManagement } from './helpers/match-management-capabilities';

const EVENT_ID = '00000000-0000-4000-8000-000000000001';

// The wall clock keeps the cutoff in the future so no fixture ages into the closed state.
function detail(extra: Partial<MatchEventDetail> = {}): MatchEventDetail {
  const startsAtMs = Date.now() + 9 * 60 * 60 * 1000;
  return makeMatchDetail({
    event_id: EVENT_ID,
    venue_name: 'Court Central',
    maps_url: 'https://www.google.com/maps/place/Court+Central',
    photo_url: null,
    timezone: 'UTC',
    as_of: new Date().toISOString(),
    duration_minutes: 90,
    starts_at: new Date(startsAtMs).toISOString(),
    registration_cutoff_at: new Date(startsAtMs - 60 * 60 * 1000).toISOString(),
    event_type: 'friendly',
    visibility: 'community_open',
    competition_status: null,
    league_name: null,
    price_minor: 850,
    currency: 'EUR',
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
    caller_badge: null,
    restriction_enabled: true,
    min_level: 2.5,
    max_level: 5,
    is_past: false,
    ...extra
  });
}

const none: MyMatchRegistration = { state: 'none' };
const accepted = (
  extra: Partial<Extract<MyMatchRegistration, { state: 'accepted' }>> = {}
): MyMatchRegistration => ({
  state: 'accepted',
  event_id: EVENT_ID,
  participation: 'playing',
  accepted_order: 3,
  position: 3,
  registration_source: 'member',
  requested_at: '2026-10-18T09:00:00.000Z',
  approved_at: null,
  accepted_at: '2026-10-18T09:41:00.000Z',
  ...extra
});

/** The roster as the server lists it: complete fours play, the rest wait. */
function rosterOf(event: MatchEventDetail): MatchRosterEntry[] {
  const count = event.playing_count + event.reserve_count;
  return Array.from({ length: count }, (_, index) => {
    const plays = index < event.playing_count;
    return {
      display_name: `Player${index + 1} Surname`,
      display_level: 3.5,
      is_provisional: false,
      participation: plays ? 'playing' : 'reserve',
      group_number: plays ? Math.floor(index / 4) + 1 : null,
      reserve_position: plays ? null : index - event.playing_count + 1,
      registration_source: 'member',
      accepted_order: index + 1
    };
  });
}

function mount(
  event: MatchEventDetail,
  registration: MyMatchRegistration | null = none,
  locale: Locale = 'en',
  props: Partial<Parameters<typeof MatchDetailPage>[0]> = {}
) {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <MatchDetailPage
        event={event}
        registration={registration}
        callerLevel={3.2}
        management={makeMatchManagement()}
        roster={rosterOf(event)}
        {...props}
      />
    </I18nextProvider>
  );
}

afterEach(cleanup);

const detailCopy = en.matches.detail;
const bars = () => document.querySelectorAll<HTMLElement>('[data-match-action-bar]');
const bar = () => {
  const [node] = bars();
  if (!node) throw new Error('missing action bar');
  return within(node);
};
const region = (name: string) => screen.getByRole('region', { name });
const texts = (node: HTMLElement) =>
  within(node)
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('match detail hero', () => {
  it('reads date, time, venue, details, group and court before the rest of the page', () => {
    mount(detail({ competition_status: 'ranked', league_name: 'Autumn League' }));
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toContain('Court Central');
    expect(screen.getByText(/^Until .+ · just for fun/)).toBeTruthy();
    expect(screen.getByText(en.matches.competition.ranked)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Group 2' })).toBeTruthy();
    expect(screen.getByText('2 places left')).toBeTruthy();
    const court = screen.getByRole('list', { name: 'Group 2 players' });
    expect(texts(court.parentElement!).slice(0, 4)).toEqual([
      'Player5 Surname, level 3.50',
      'Player6 Surname, level 3.50',
      detailCopy.yourPlace,
      detailCopy.free
    ]);
    const also = region(detailCopy.alsoPlaying);
    expect(within(also).getByRole('link', { name: 'Group 1' })).toBeTruthy();
    expect(
      within(also).getByRole('link', { name: detailCopy.allPlayers }).getAttribute('href')
    ).toBe(`/matches/${EVENT_ID}/players`);
    expect(within(also).getByRole('link', { name: 'Group 1' }).getAttribute('href')).toBe(
      `/matches/${EVENT_ID}/players#group-1`
    );
    expect(heading.compareDocumentPosition(also) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ['competitive', 'ranked', 'Autumn League', 'Autumn League'],
    ['competitive', 'unranked', null, 'competitive']
  ] as const)('names a %s %s match in the hero', (type, status, league, note) => {
    mount(detail({ event_type: type, competition_status: status, league_name: league }));
    expect(screen.getByText(new RegExp(`^Until .+ · ${note}`))).toBeTruthy();
    expect(screen.getByText(en.matches.competition[status])).toBeTruthy();
  });

  it('says the players cannot be shown, and keeps the match and its action', () => {
    mount(detail(), none, 'en', { roster: null });
    expect(screen.getByRole('heading', { name: detailCopy.playersUnavailable })).toBeTruthy();
    expect(screen.getByRole('button', { name: en.loadError.retry })).toBeTruthy();
    expect(screen.queryByRole('list', { name: /Group \d players/ })).toBeNull();
    expect(screen.getByRole('button', { name: en.matchRegistration.join.button })).toBeTruthy();
  });

  it('lists the reserve queue with the place a newcomer would take', () => {
    mount(detail({ maximum_registrations: 7 }));
    const queue = region(en.matchRegistration.roster.reserveTitle);
    expect(texts(queue)).toEqual([
      expect.stringContaining('1'),
      expect.stringContaining('2'),
      expect.stringContaining(detailCopy.yourPlace)
    ]);
    expect(screen.getByText('Full. 2 players are waiting.')).toBeTruthy();
    expect(screen.getByRole('button', { name: detailCopy.action.joinReserve })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Group 2 players' })).toBeNull();
  });

  it('keeps a reconfirming match as the card shows it: a newcomer is a reserve', () => {
    mount(detail({ accepted_count: 8, maximum_registrations: 10 }));
    expect(screen.getByRole('list', { name: 'Group 1 players' })).toBeTruthy();
    expect(screen.getByRole('button', { name: detailCopy.action.joinReserve })).toBeTruthy();
  });

  it('shows no average in a friendly match', () => {
    mount(detail({ accepted_count: 4, reserve_count: 0, maximum_registrations: null }));
    expect(screen.queryByText(/average/i)).toBeNull();
  });
});

describe('facts and approval rows', () => {
  it('shows the level range, price and closing time', () => {
    mount(detail());
    expect(screen.getByText('2.5–5.0')).toBeTruthy();
    expect(screen.getByText('€8.50')).toBeTruthy();
    expect(screen.getByText(/^closes (today|tonight|tomorrow)$/)).toBeTruthy();
  });

  it.each([
    ['en', detailCopy.facts.any, detailCopy.facts.anyLevel],
    ['es', es.matches.detail.facts.any, es.matches.detail.facts.anyLevel],
    ['pt-BR', pt.matches.detail.facts.any, pt.matches.detail.facts.anyLevel]
  ] as const)('reads an open level in %s', (locale, value, label) => {
    mount(detail({ restriction_enabled: false, min_level: null, max_level: null }), none, locale);
    expect(screen.getByText(value, { selector: 'dd' }).previousElementSibling?.textContent).toBe(
      label
    );
  });

  it.each([
    ['a guest', { caller_eligibility: 'nonmember' }, detailCopy.approval.guests],
    [
      'a level outside',
      { caller_eligibility: 'out_of_range' },
      'Your 3.20 is outside the level range'
    ],
    [
      'approval of everyone',
      { caller_eligibility: 'member' },
      'Your 3.20 is inside the level range'
    ]
  ] as const)('explains approval for %s', (_case, extra, reason) => {
    mount(detail({ ...extra, caller_requires_approval: true, creator_name: 'Nuria Gil' }));
    expect(screen.getByText('Nuria approves each player')).toBeTruthy();
    expect(screen.getByText(reason)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: en.matchRegistration.join.requestButton })
    ).toBeTruthy();
  });

  it('names no one when the organizer has no name', () => {
    mount(detail({ caller_requires_approval: true, creator_name: null }));
    expect(screen.getByText(detailCopy.approval.organizer)).toBeTruthy();
  });

  it('warns that an unranked competitive match changes the level', () => {
    mount(detail({ event_type: 'competitive', competition_status: 'unranked' }));
    expect(screen.getByText(detailCopy.approval.levelChanges)).toBeTruthy();
    expect(screen.getByText(detailCopy.approval.leagueUnchanged)).toBeTruthy();
  });
});

describe('every state has a way forward', () => {
  const join = en.matchRegistration.join;
  const community: MatchCommunity = {
    status: 'ok',
    community: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Northside Padel',
      description: null,
      logo_path: null,
      city_label: null,
      visibility: 'public',
      join_policy: 'instant',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      member_count: 4
    },
    membership: null
  };
  const ranked = { caller_eligibility: 'ranked_members_only' } as const;
  const cases: Array<{
    name: string;
    frame: string;
    event: Partial<MatchEventDetail>;
    registration?: MyMatchRegistration;
    community?: MatchCommunity;
    helper: string;
    button?: string;
    link?: boolean;
  }> = [
    {
      name: 'direct join',
      frame: 'fo8Zn',
      event: {},
      helper: 'Your 3.20 fits. You play once the group has four.',
      button: join.button
    },
    {
      name: 'approval',
      frame: 'eYIgj / nNzWb',
      event: { caller_eligibility: 'nonmember', caller_requires_approval: true },
      helper: detailCopy.action.noPlaceHeld,
      button: join.requestButton
    },
    {
      name: 'reserve only',
      frame: 'SYMLa',
      event: { maximum_registrations: 7 },
      helper: detailCopy.action.ifLeaves,
      button: detailCopy.action.joinReserve
    },
    {
      name: 'closed',
      frame: 'tYXlh',
      event: { registration_cutoff_at: '2020-01-01T00:00:00.000Z', registration_open: false },
      helper: detailCopy.action.closed,
      link: true
    },
    {
      name: 'limit reached',
      frame: 'vZO5e',
      event: { accepted_count: 8, maximum_registrations: 8, registration_open: false },
      helper: detailCopy.action.limit,
      link: true
    },
    {
      name: 'members only',
      frame: 'JLqMT',
      event: ranked,
      community,
      helper: "Join the community, then you're in Group 2.",
      button: 'Join Northside Padel to play'
    },
    {
      name: 'private community',
      frame: 'JLqMT',
      event: ranked,
      community: { status: 'ok', community: null, membership: null },
      helper: detailCopy.community.membersOnly,
      link: true
    },
    {
      name: 'membership requested',
      frame: 'JLqMT',
      event: ranked,
      community: { ...community, membership: 'pending' },
      helper: 'Northside Padel is checking your request',
      link: true
    },
    {
      name: 'community unread',
      frame: 'JLqMT',
      event: ranked,
      community: { status: 'error' },
      helper: detailCopy.community.readFailed,
      button: en.matches.retry
    },
    {
      name: 'invite only, not invited',
      frame: 'none',
      event: { caller_eligibility: null, visibility: 'invite_only' },
      helper: en.matchRegistration.feedback.inviteOnly,
      link: true
    }
  ];

  it.each(cases)('$name ($frame)', (c) => {
    mount(detail(c.event), c.registration ?? none, 'en', { community: c.community ?? null });
    expect(bars()).toHaveLength(1);
    expect(bar().getByText(c.helper)).toBeTruthy();
    const buttons = bar().queryAllByRole<HTMLButtonElement>('button');
    expect(buttons.map((button) => button.textContent)).toEqual(c.button ? [c.button] : []);
    expect(buttons.every((button) => !button.disabled)).toBe(true);
    expect(bar().queryAllByRole('link')).toHaveLength(c.link ? 1 : 0);
  });

  it('shows the community card for a members-only match', () => {
    mount(detail(ranked), none, 'en', { community });
    expect(screen.getByRole('heading', { name: 'Northside Padel' })).toBeTruthy();
    expect(screen.getByText(detailCopy.community.hosts)).toBeTruthy();
  });

  it('keeps the status card for a player with a place, and no join bar', () => {
    mount(detail(), accepted());
    expect(screen.getByRole('heading', { name: "You're in Group 1" })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Group 1 players' })).toBeTruthy();
    expect(bar().getByRole('button').textContent).toBe('Share match');
  });
});

describe('the started match', () => {
  const EIGHT_HOURS = 8 * 60 * 60 * 1000;
  const startedMatch = (extra: Partial<MatchEventDetail> = {}) => {
    const now = new Date('2026-10-20T20:00:00Z');
    return detail({
      as_of: now.toISOString(),
      starts_at: '2026-10-20T10:30:00.000Z',
      registration_cutoff_at: new Date(now.getTime() - EIGHT_HOURS * 2).toISOString(),
      is_past: true,
      registration_open: false,
      accepted_count: 8,
      playing_count: 8,
      reserve_count: 0,
      group_count: 2,
      event_type: 'competitive',
      competition_status: 'ranked',
      league_name: 'Autumn League',
      result_summary: {
        ...makeMatchDetail().result_summary,
        expected_group_count: 2,
        unsubmitted_group_count: 2
      },
      ...extra
    });
  };
  const mountStarted = (
    event = startedMatch(),
    props: Partial<Parameters<typeof MatchDetailPage>[0]> = {}
  ) =>
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage
          event={event}
          registration={accepted({ accepted_order: 1, position: 1 })}
          callerLevel={3.2}
          management={startedManagement()}
          roster={rosterOf(event)}
          {...props}
        />
      </I18nextProvider>
    );
  // What the server sends every reader once a match has begun.
  const startedManagement = (extra: Parameters<typeof makeMatchManagement>[0] = {}) => {
    const actions = makeMatchManagement().actions;
    return makeMatchManagement({
      phase: 'started',
      actions: {
        ...actions,
        withdraw: { allowed: false, reason: 'started' },
        edit: { allowed: false, reason: 'started' },
        cancel: { allowed: false, reason: 'started' },
        submit: { allowed: false, reason: 'started' }
      },
      ...extra
    });
  };
  const recorder = startedManagement({
    correction: { available: true, target: 'record_result', event_id: EVENT_ID }
  });
  const recordLink = () => screen.queryByRole('link', { name: en.matches.results.title });

  it('shows the own group and the others, without terms, place cards or a bar', () => {
    mountStarted();
    expect(screen.getByText(detailCopy.startedToday)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: detailCopy.yourGroup })).toBeTruthy();
    expect(screen.getByText('Group 1', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText(en.matches.competition.ranked)).toBeTruthy();
    expect(region(detailCopy.alsoPlaying)).toBeTruthy();
    expect(screen.queryByText(detailCopy.facts.perPlayer)).toBeNull();
    expect(screen.queryByRole('region', { name: detailCopy.details.title })).toBeNull();
    expect(screen.queryByText(en.matchRegistration.place.plansTitle)).toBeNull();
    expect(screen.queryByText(en.matches.management.unavailable.started)).toBeNull();
    expect(bars()).toHaveLength(0);
    expect(recordLink()).toBeNull();
  });

  it('offers "Record result" in the bar only with the result permission', () => {
    mountStarted(undefined, { management: recorder });
    expect(bar().getByText(detailCopy.action.started)).toBeTruthy();
    expect(recordLink()?.getAttribute('href')).toBe(`/matches/${EVENT_ID}/record`);
  });

  it('names the date once the match day is over', () => {
    mountStarted(startedMatch({ as_of: '2026-11-12T09:00:00.000Z' }));
    expect(screen.queryByText(detailCopy.startedToday)).toBeNull();
    expect(screen.getByText('Tue, Oct 20')).toBeTruthy();
  });

  it('tells a reserve who did not play, with a way on', () => {
    const event = startedMatch({
      accepted_count: 5,
      playing_count: 4,
      reserve_count: 0,
      reserve_not_playing_count: 1,
      group_count: 1
    });
    mountStarted(event, {
      registration: accepted({
        participation: 'reserve_not_playing',
        accepted_order: 5,
        position: 5
      })
    });
    expect(
      screen.getByRole('heading', { name: en.matchRegistration.place.notPlayingTitle })
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: detailCopy.action.findAnother })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Group 1' })).toBeTruthy();
  });

  // A pending row is only a read from just before the cutoff: it may not still promise an answer.
  it.each([
    [
      'pending request',
      {
        state: 'pending',
        event_id: EVENT_ID,
        registration_source: 'member',
        requested_at: '2026-10-18T09:00:00.000Z'
      },
      en.matchRegistration.place.expiredTitle
    ],
    [
      'declined request',
      {
        state: 'rejected',
        event_id: EVENT_ID,
        registration_source: 'member',
        resolved_at: '2026-10-18T10:00:00.000Z'
      },
      en.matchRegistration.place.declinedTitle
    ]
  ] as const)('tells a %s how it ended, with a way on', (_case, registration, title) => {
    mountStarted(undefined, { registration });
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(screen.queryByText(en.matchRegistration.waiting.pill)).toBeNull();
    expect(screen.queryByRole('button', { name: /request|join/i })).toBeNull();
    expect(screen.getByRole('link', { name: detailCopy.action.findAnother })).toBeTruthy();
  });

  it('drops an accepted invitation, which has nothing left to point at', () => {
    mountStarted(undefined, {
      invitation: {
        invitation_id: EVENT_ID,
        status: 'accepted',
        effective_status: 'accepted',
        expires_at: '2026-10-20T08:00:00.000Z',
        responded_at: '2026-10-18T09:00:00.000Z',
        inviter_name: null
      }
    });
    expect(screen.queryByText(en.matches.invitations.acceptedUnnamed)).toBeNull();
    expect(screen.queryByRole('region', { name: en.matches.invitations.title })).toBeNull();
  });

  it('never reads a failed result read as "no result yet"', () => {
    mountStarted(undefined, { proposalsError: true, management: recorder });
    expect(screen.getByText(en.matches.results.errors.unavailable)).toBeTruthy();
    expect(screen.queryByText(detailCopy.startedToday)).toBeNull();
    expect(screen.queryByText(detailCopy.action.started)).toBeNull();
  });
});

describe('the way to the players page', () => {
  const allPlayers = () => screen.queryByRole('link', { name: detailCopy.allPlayers });

  it('is offered with a single group, which has no "Also playing"', () => {
    mount(
      detail({ accepted_count: 4, playing_count: 4, reserve_count: 0, maximum_registrations: 4 })
    );
    expect(screen.queryByRole('region', { name: detailCopy.alsoPlaying })).toBeNull();
    expect(allPlayers()?.getAttribute('href')).toBe(`/matches/${EVENT_ID}/players`);
  });

  it('is left out when nobody is registered or the players cannot be read', () => {
    mount(detail({ accepted_count: 0, playing_count: 0, reserve_count: 0, group_count: 0 }));
    expect(allPlayers()).toBeNull();
    cleanup();
    mount(detail(), none, 'en', { roster: null });
    expect(allPlayers()).toBeNull();
  });

  it("leads from the caller's place card to their group", () => {
    mount(detail({ accepted_count: 4, playing_count: 4, reserve_count: 0 }), accepted());
    expect(
      screen.getByRole('link', { name: en.matchRegistration.place.seeGroup }).getAttribute('href')
    ).toBe(`/matches/${EVENT_ID}/players#group-1`);
  });
});

const northside: MatchCommunity = {
  status: 'ok',
  community: {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Northside Padel',
    description: null,
    logo_path: null,
    city_label: null,
    visibility: 'public',
    join_policy: 'instant',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    member_count: 4
  },
  membership: null
};

describe('set pairs', () => {
  const paired = () => {
    const event = detail({
      team_assignment_mode: 'PREDEFINED_TEAMS',
      accepted_count: 4,
      reserve_count: 0,
      maximum_registrations: 4
    });
    const roster = rosterOf(event).map((entry, index) => ({
      ...entry,
      planned_team: index < 2 ? ('team_a' as const) : ('team_b' as const)
    }));
    return { event, roster };
  };
  const oneList = () => screen.queryByRole('list', { name: 'Group 1 players' });

  it('are not drawn for a reader outside the match', () => {
    const { event, roster } = paired();
    mount(event, none, 'en', { roster });
    expect(oneList()).toBeTruthy();
    expect(screen.queryByRole('list', { name: en.matches.results.teams.team_a })).toBeNull();
  });

  it("puts the organizer's Pairs card directly below the hero", () => {
    const { event, roster } = paired();
    mount(event, accepted(), 'en', {
      roster,
      isCreator: true,
      management: makeMatchManagement({ is_organizer: true }),
      managementParticipants: roster.map((entry, index) => ({
        user_id: `player-${index}`,
        registration_id: `registration-${index}`,
        attempt_id: `attempt-${index}`,
        display_name: entry.display_name,
        display_level: entry.display_level,
        lifecycle: 'accepted' as const,
        participation: 'playing' as const,
        accepted_order: entry.accepted_order,
        is_provisional: false,
        has_planned_pair: true
      }))
    });
    const card = screen.getByRole('region', { name: en.matches.pairs.title });
    expect(
      card.parentElement?.previousElementSibling?.contains(
        screen.getByRole('heading', { level: 1 })
      )
    ).toBe(true);
  });

  it('are drawn for a player of the match', () => {
    const { event, roster } = paired();
    mount(event, accepted(), 'en', { roster });
    expect(oneList()).toBeNull();
  });
});

describe('joining the community promises only a place the player can count on', () => {
  const ranked = { caller_eligibility: 'ranked_members_only' } as const;
  const approval: MatchCommunity = {
    ...northside,
    community: { ...northside.community!, join_policy: 'admin_approval' }
  };

  it.each([
    ['the community approves members', approval, {}, 3.2],
    ['the level is outside the range', northside, {}, 6],
    ['the level is unknown', northside, {}, null]
  ] as const)('says no place is held when %s', (_case, community, extra, callerLevel) => {
    mount(detail({ ...ranked, ...extra }), none, 'en', { community, callerLevel });
    expect(bar().getByText(detailCopy.community.first)).toBeTruthy();
    expect(screen.queryByText(detailCopy.yourPlace)).toBeNull();
  });

  it('draws no queue place either', () => {
    mount(detail({ ...ranked, maximum_registrations: 7 }), none, 'en', { community: approval });
    expect(screen.queryByText(detailCopy.yourPlace)).toBeNull();
    expect(bar().getByText(detailCopy.community.first)).toBeTruthy();
  });

  it('still names the place when joining is instant and the level fits', () => {
    mount(detail(ranked), none, 'en', { community: northside });
    expect(bar().getByText("Join the community, then you're in Group 2.")).toBeTruthy();
    expect(screen.getAllByText(detailCopy.yourPlace).length).toBeGreaterThan(0);
  });
});

describe('a maximum under four', () => {
  const tiny = {
    maximum_registrations: 3,
    accepted_count: 1,
    playing_count: 0,
    reserve_count: 1,
    group_count: 0
  };

  it('tells a newcomer no group can form, never that they play or queue', () => {
    mount(detail(tiny));
    expect(bar().getByText(detailCopy.action.noGroup)).toBeTruthy();
    expect(screen.queryByText(detailCopy.action.ifLeaves)).toBeNull();
    expect(screen.queryByText(/waiting|first in the queue/)).toBeNull();
    expect(bar().getByRole('button', { name: en.matchRegistration.join.button })).toBeTruthy();
  });

  it('says the same on the reserve card', () => {
    mount(detail(tiny), accepted({ participation: 'reserve', accepted_order: 1, position: 1 }));
    expect(screen.getByRole('heading', { name: "You're reserve 1" })).toBeTruthy();
    expect(screen.getByText(detailCopy.action.noGroup)).toBeTruthy();
    expect(screen.queryByText(en.matchRegistration.place.reserveBody)).toBeNull();
  });
});

describe('a pending invitation', () => {
  const invitation = {
    invitation_id: EVENT_ID,
    status: 'pending',
    effective_status: 'pending',
    expires_at: '2030-10-20T08:00:00.000Z',
    responded_at: null,
    inviter_name: null
  } as const;
  const invited = { caller_is_invited: true, visibility: 'invite_only' } as const;
  const gone: MyMatchRegistration = {
    state: 'removed_by_creator',
    event_id: EVENT_ID,
    attempt_id: EVENT_ID,
    accepted_order: 2,
    accepted_at: '2026-10-18T08:00:00.000Z',
    left_at: null,
    removal_reason: null,
    registration_source: 'member'
  };
  const barButtons = () =>
    [...document.querySelectorAll('[data-match-action-bar] button, [data-match-action-bar] a')].map(
      (node) => node.textContent
    );
  const answer = [en.matches.invitations.accept, en.matches.invitations.declineShort];
  const declineOnly = [en.matches.invitations.declineShort];

  it.each([
    [
      'the match is full',
      { ...invited, accepted_count: 8, registration_open: false },
      none,
      en.matches.invitations.place.full,
      declineOnly
    ],
    [
      'the match is for members only',
      { ...invited, caller_eligibility: 'ranked_members_only' as const },
      none,
      en.matches.invitations.errors.rankedMembersOnly,
      declineOnly
    ],
    ['the player was removed and invited again', invited, gone, null, answer]
  ] as const)('owns the only bar when %s', (_case, extra, registration, note, buttons) => {
    mount(detail(extra), registration, 'en', { invitation });
    expect(barButtons()).toEqual(buttons);
    expect(screen.queryAllByText(note ?? en.matches.invitations.place.full)).toHaveLength(
      note ? 1 : 0
    );
  });

  it('gives a declined invitation another way on', () => {
    mount(detail(invited), none, 'en', {
      invitation: {
        ...invitation,
        status: 'declined',
        effective_status: 'declined',
        responded_at: '2026-10-18T09:00:00.000Z',
        inviter_name: null
      }
    });
    expect(barButtons()).toEqual([detailCopy.action.findAnother]);
  });

  it('offers a retry when the invitation could not be read', () => {
    mount(detail(invited), none, 'en', { invitation: null });
    expect(bar().getByText(en.matches.invitations.unread)).toBeTruthy();
    expect(barButtons()).toEqual([en.matches.retry]);
  });
});

describe('the cutoff passing while the page is open', () => {
  const HOUR = 60 * 60 * 1000;
  const left: MyMatchRegistration = {
    state: 'withdrawn',
    event_id: EVENT_ID,
    attempt_id: EVENT_ID,
    accepted_order: 2,
    accepted_at: '2026-10-18T08:00:00.000Z',
    left_at: null,
    removal_reason: null,
    registration_source: 'member'
  };

  function closeWhileOpen(isCreator: boolean) {
    const before = detail();
    const view = mount(before, left, 'en', { isCreator });
    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage
          event={{
            ...before,
            as_of: new Date(Date.parse(before.registration_cutoff_at) + HOUR).toISOString(),
            registration_open: false
          }}
          registration={left}
          isCreator={isCreator}
          management={makeMatchManagement()}
          roster={rosterOf(before)}
        />
      </I18nextProvider>
    );
  }

  it('leaves a player who left a way on', () => {
    closeWhileOpen(false);
    expect(screen.getByRole('link', { name: detailCopy.action.findAnother })).toBeTruthy();
  });

  it('tells the organizer who left that registration closed', () => {
    closeWhileOpen(true);
    expect(screen.getByText(en.matches.management.errors.closed)).toBeTruthy();
    expect(screen.queryByRole('button', { name: en.matches.management.reenter })).toBeNull();
  });
});

describe('the organizer', () => {
  const away: MyMatchRegistration = {
    state: 'withdrawn',
    event_id: EVENT_ID,
    attempt_id: EVENT_ID,
    accepted_order: 1,
    accepted_at: '2026-10-18T08:00:00.000Z',
    left_at: null,
    removal_reason: null,
    registration_source: 'creator'
  };
  const rejoin = () => screen.queryByRole('button', { name: en.matches.management.reenter });

  it('who left can rejoin an open match', () => {
    mount(detail({ caller_eligibility: 'creator' }), away, 'en', { isCreator: true });
    expect(rejoin()).toBeTruthy();
  });

  it('is not offered a rejoin the server refuses on an invite-only match', () => {
    mount(detail({ caller_eligibility: 'creator', visibility: 'invite_only' }), away, 'en', {
      isCreator: true
    });
    expect(rejoin()).toBeNull();
  });

  it.each([
    ['outside the range', 6],
    ['unknown', null]
  ])('is offered their place back with a level %s', (_case, callerLevel) => {
    mount(detail({ caller_eligibility: 'creator' }), away, 'en', { isCreator: true, callerLevel });
    expect(rejoin()).toBeTruthy();
    expect(screen.getAllByText(detailCopy.yourPlace).length).toBeGreaterThan(0);
    expect(bar().queryByText(detailCopy.action.noPlaceHeld)).toBeNull();
    expect(
      screen.queryByRole('button', { name: en.matchRegistration.join.requestButton })
    ).toBeNull();
  });

  it('is told when the player list for their tools could not be read', async () => {
    const onRetry = vi.fn<() => void>();
    mount(detail({ caller_eligibility: 'creator' }), accepted(), 'en', {
      isCreator: true,
      managementError: true,
      onRetry
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(en.matches.management.errors.unavailable);
    await userEvent.click(within(alert).getByRole('button', { name: en.loadError.retry }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('an organizer with a place', () => {
  const four = { accepted_count: 4, reserve_count: 0, maximum_registrations: null } as const;
  const match = (extra: Partial<MatchEventDetail> = {}) =>
    detail({ event_type: 'competitive', competition_status: 'unranked', ...four, ...extra });

  it('reads the terms, the group average and "Full" (frame YpxUC)', () => {
    mount(match(), accepted(), 'en', { isCreator: true });
    expect(screen.getByText('€8.50')).toBeTruthy();
    expect(screen.getByText('2.5–5.0')).toBeTruthy();
    expect(screen.getByText('Group average 3.50')).toBeTruthy();
    expect(screen.getByText(en.matches.seats.full)).toBeTruthy();
  });

  it('reads the terms and no average while the group fills (frame fRHJZ)', () => {
    mount(match({ accepted_count: 2, playing_count: 0, reserve_count: 2 }), accepted(), 'en', {
      isCreator: true
    });
    expect(screen.getByText('€8.50')).toBeTruthy();
    expect(screen.queryByText(/average/i)).toBeNull();
    expect(screen.getByText('2 places left')).toBeTruthy();
  });

  it('changes nothing for another player with a place', () => {
    mount(match(), accepted());
    expect(screen.queryByText('€8.50')).toBeNull();
    expect(screen.getByText('Your group averages 3.50')).toBeTruthy();
    expect(screen.getByText('4/4 playing')).toBeTruthy();
  });
});

describe('place requests row', () => {
  const organizer = (
    requests: { open: number; answered: number } | null,
    event: Partial<MatchEventDetail> = {},
    props: Partial<Parameters<typeof MatchDetailPage>[0]> = {}
  ) =>
    mount(detail({ caller_eligibility: 'creator', ...event }), accepted(), 'en', {
      isCreator: true,
      requests,
      ...props
    });
  const entry = en.matchRegistration.requests.entry;
  const row = () => screen.queryByRole('link', { name: /place request/i });
  const before = (first: Node, second: Node) =>
    Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
  const venue = () => screen.getByRole('link', { name: /Court Central/ });

  it.each([
    [1, '1 place request'],
    [3, '3 place requests']
  ])('names the count of %i open requests, above the players', (open, name) => {
    organizer({ open, answered: 1 });
    const link = screen.getByRole('link', { name });
    expect(link.getAttribute('href')).toBe(`/matches/${EVENT_ID}/requests`);
    expect(screen.getByText(entry.waiting)).toBeTruthy();
    expect(before(link, region(detailCopy.alsoPlaying))).toBe(true);
    // Nothing is answered here any more.
    expect(screen.queryByRole('button', { name: /^(Approve|Decline)/ })).toBeNull();
  });

  it('stays as a plain row further down once all are answered, and follows a newer read', () => {
    const view = organizer({ open: 0, answered: 2 });
    const link = screen.getByRole('link', { name: en.matchRegistration.requests.title });
    expect(screen.getByText(entry.allAnswered)).toBeTruthy();
    expect(before(venue(), link)).toBe(true);
    view.unmount();
    organizer({ open: 2, answered: 0 });
    expect(screen.getByRole('link', { name: '2 place requests' })).toBeTruthy();
  });

  it('asks for no answer after registration closed', () => {
    organizer(
      { open: 2, answered: 0 },
      { registration_cutoff_at: '2020-01-01T00:00:00.000Z', registration_open: false }
    );
    expect(screen.getByRole('link', { name: en.matchRegistration.requests.title })).toBeTruthy();
    expect(screen.queryByText(entry.waiting)).toBeNull();
    expect(screen.queryByText(entry.allAnswered)).toBeNull();
  });

  it('stays when the requests could not be read, so the page can offer a retry', () => {
    organizer(null, {}, { requestsError: true });
    expect(screen.getByRole('link', { name: en.matchRegistration.requests.title })).toBeTruthy();
    expect(screen.queryByText(entry.allAnswered)).toBeNull();
  });

  it.each([
    ['never had a request', { open: 0, answered: 0 }, {}, {}],
    ['was cancelled', { open: 1, answered: 0 }, { status: 'cancelled' as const }, {}],
    ['has started', { open: 1, answered: 0 }, { is_past: true }, {}],
    ['is read by a player', { open: 1, answered: 1 }, {}, { isCreator: false }]
  ])('shows nothing when the match %s', (_name, requests, event, props) => {
    organizer(requests, event, props);
    expect(row()).toBeNull();
  });
});

describe('a closed match', () => {
  it('states that it is closed once above the bar', () => {
    mount(
      detail({ registration_cutoff_at: '2020-01-01T00:00:00.000Z', registration_open: false }),
      accepted(),
      'en',
      {
        management: makeMatchManagement({
          actions: {
            ...makeMatchManagement().actions,
            withdraw: { allowed: false, reason: 'closed' }
          }
        })
      }
    );
    expect(screen.getByText(detailCopy.pill.closed)).toBeTruthy();
    expect(screen.queryByText(en.matches.detail.statusTitles.closed)).toBeNull();
  });
});

describe('sentence-case copy', () => {
  const keys: Array<(tree: typeof en) => string> = [
    (tree) => tree.matchRegistration.roster.reserveTitle,
    (tree) => tree.matchRegistration.roster.notPlayingTitle,
    (tree) => tree.matchRegistration.place.plansTitle,
    (tree) => tree.matchRegistration.join.button,
    (tree) => tree.matchRegistration.join.requestButton,
    (tree) => tree.matchRegistration.queue.approve,
    (tree) => tree.matchRegistration.queue.decline,
    (tree) => tree.matchRegistration.place.declinedTitle,
    (tree) => tree.matchRegistration.place.expiredTitle,
    (tree) => tree.matchRegistration.place.approvedTitle
  ];
  it.each([
    ['en', en],
    ['pt-BR', pt],
    ['es', es]
  ] as const)('keeps registration badges and controls out of capitals in %s', (_locale, tree) => {
    const capitals = keys
      .map((pick) => pick(tree).replace(/\{\{[^}]+\}\}/g, ''))
      .filter((value) => value === value.toUpperCase());
    expect(capitals).toEqual([]);
  });
});

describe('accessibility and access', () => {
  it('announces the status banner politely', () => {
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchStatusBanner variant="closed" />
      </I18nextProvider>
    );
    const live = screen.getByRole('status');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.getAttribute('aria-atomic')).toBe('true');
  });

  it('keeps the primary action a focusable native button', () => {
    mount(detail());
    const button = screen.getByRole('button', { name: en.matchRegistration.join.button });
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('type')).toBe('button');
  });

  it('offers no public match route: the detail stays under the protected layout (D3)', () => {
    const routes = readdirSync('src/routes');
    expect(routes).toContain('_protected.matches.$eventId.tsx');
    expect(routes.filter((file) => /^matches[.$]/.test(file))).toEqual([]);
  });
});
