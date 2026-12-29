/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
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
  props: { roster?: MatchRosterEntry[] | null; community?: MatchCommunity | null } = {}
) {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <MatchDetailPage
        event={event}
        registration={registration}
        callerLevel={3.2}
        management={makeMatchManagement()}
        roster={props.roster === undefined ? rosterOf(event) : props.roster}
        community={props.community ?? null}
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

  it('leaves the sticky bar to a pending invitation', () => {
    mount(detail({ caller_is_invited: true, visibility: 'invite_only' }), none);
    expect(bars()).toHaveLength(0);
  });

  it('keeps the status card for a player with a place, and no join bar', () => {
    mount(detail(), accepted());
    expect(screen.getByRole('heading', { name: "You're in Group 1" })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Group 1 players' })).toBeTruthy();
    expect(bar().getByRole('button').textContent).toBe('Share match');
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

describe('sentence-case copy', () => {
  const keys: Array<(tree: typeof en) => string> = [
    (tree) => tree.matchRegistration.badges.playing,
    (tree) => tree.matchRegistration.badges.guest,
    (tree) => tree.matchRegistration.roster.groupTitle,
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
