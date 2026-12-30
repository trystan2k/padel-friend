/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n, type Locale } from '../src/i18n/config';
import { MatchPlayersPage } from '../src/features/matches/MatchPlayersPage';
import type { ManagementParticipant } from '../src/features/matches/match-management-model';
import type {
  MatchRosterEntry,
  MyMatchRegistration
} from '../src/features/matches/match-registration-model';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import pt from '../src/locales/pt-BR/translation.json';
import { makeMatchDetail } from './helpers/match-fixtures';
import { makeMatchManagement } from './helpers/match-management-capabilities';

const mocks = vi.hoisted(() => ({
  refresh: vi.fn<(options: unknown) => void>(),
  remove: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>()
}));
vi.mock('../src/lib/use-route-refresh', () => ({ useRouteRefresh: mocks.refresh }));
vi.mock('../src/features/matches/match-management.functions', () => ({
  removeMatchRegistration: mocks.remove,
  withdrawMatchRegistration: vi.fn<(...args: unknown[]) => Promise<unknown>>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate: mocks.invalidate }),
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

const EVENT_ID = '00000000-0000-4000-8000-000000000001';
const copy = en.matches.players;
const roster = en.matchRegistration.roster;

const player = (order: number, extra: Partial<MatchRosterEntry> = {}): MatchRosterEntry => ({
  accepted_order: order,
  display_name: `Player ${order}`,
  display_level: 3.5,
  is_provisional: false,
  participation: 'playing',
  registration_source: 'member',
  group_number: Math.floor((order - 1) / 4) + 1,
  reserve_position: null,
  ...extra
});
const waiting = (order: number, position: number, extra: Partial<MatchRosterEntry> = {}) =>
  player(order, {
    participation: 'reserve',
    group_number: null,
    reserve_position: position,
    ...extra
  });
const four = (from = 1) => [0, 1, 2, 3].map((index) => player(from + index));

const detail = (extra: Parameters<typeof makeMatchDetail>[0] = {}) =>
  makeMatchDetail({
    event_id: EVENT_ID,
    starts_at: '2030-09-28T10:30:00.000Z',
    registration_cutoff_at: '2030-09-28T09:00:00.000Z',
    as_of: '2030-09-20T10:00:00.000Z',
    timezone: 'UTC',
    event_type: 'competitive',
    accepted_count: 4,
    playing_count: 4,
    reserve_count: 0,
    maximum_registrations: null,
    ...extra
  });

const accepted = (order: number): MyMatchRegistration => ({
  state: 'accepted',
  event_id: EVENT_ID,
  attempt_id: 'own-attempt',
  participation: 'playing',
  accepted_order: order,
  position: order,
  registration_source: 'member',
  requested_at: '2030-09-01T09:00:00.000Z',
  approved_at: null,
  accepted_at: '2030-09-01T09:00:00.000Z'
});

const participant = (
  order: number,
  extra: Partial<ManagementParticipant> = {}
): ManagementParticipant => ({
  registration_id: `registration-${order}`,
  user_id: `user-${order}`,
  attempt_id: `attempt-${order}`,
  display_name: `Player ${order}`,
  display_level: 3.5,
  is_provisional: false,
  lifecycle: 'accepted',
  participation: 'playing',
  accepted_order: order,
  required_generation: 0,
  confirmed_generation: 0,
  ...extra
});

const organizer = () =>
  makeMatchManagement({
    is_organizer: true,
    actions: { ...makeMatchManagement().actions, remove: { allowed: true, reason: null } }
  });

function element(
  props: Partial<Parameters<typeof MatchPlayersPage>[0]> = {},
  locale: Locale = 'en'
) {
  return (
    <I18nextProvider i18n={createI18n(locale)}>
      <MatchPlayersPage
        eventId={EVENT_ID}
        event={detail()}
        onRetry={() => undefined}
        registration={{ state: 'none' }}
        roster={four()}
        {...props}
      />
    </I18nextProvider>
  );
}
const mount = (...args: Parameters<typeof element>) => render(element(...args));

const list = (name: string) => screen.getByRole('list', { name });
const rows = (name: string) => within(list(name)).getAllByRole('listitem');
const actionsFor = (name: string) =>
  screen.queryByRole('button', {
    name: en.matches.management.participantActions.replace('{{name}}', name)
  });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.invalidate.mockResolvedValue();
});
afterEach(cleanup);

describe('players page content', () => {
  const full = () => ({
    event: detail({
      accepted_count: 11,
      playing_count: 8,
      reserve_count: 2,
      reserve_not_playing_count: 1,
      maximum_registrations: 11
    }),
    roster: [
      ...four(),
      ...four(5),
      waiting(9, 1),
      waiting(10, 2, { is_provisional: true }),
      player(11, {
        participation: 'reserve_not_playing',
        group_number: null,
        reserve_position: 3
      })
    ]
  });

  it('has one title, the match line, a list per group and the other sections', () => {
    mount(full());
    expect(screen.getAllByRole('heading', { level: 1 }).map((node) => node.textContent)).toEqual([
      copy.title
    ]);
    expect(screen.getByText(/^Sat, Sep 28, 10:30\sAM.* · 8 playing, 2 reserve$/)).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)).toEqual([
      'Group 1',
      'Group 2',
      roster.reserveTitle,
      roster.notPlayingTitle
    ]);
    expect(rows('Group 1')).toHaveLength(4);
    expect(screen.getAllByText('Average 3.50')).toHaveLength(2);
    expect(rows(roster.reserveTitle).map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^1.*Player 9/),
      expect.stringMatching(/^2.*Player 10.*Provisional/)
    ]);
    expect(screen.getByText(roster.orderNote)).toBeTruthy();
    expect(within(list(roster.notPlayingTitle)).getByText(copy.notPlayingReason)).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.back }).getAttribute('href')).toBe(
      `/matches/${EVENT_ID}`
    );
  });

  it('turns every waiting player into "not playing" once registration has closed', () => {
    mount({ ...full(), event: detail({ ...full().event, as_of: '2030-09-28T09:30:00.000Z' }) });
    expect(screen.queryByRole('heading', { name: roster.reserveTitle })).toBeNull();
    expect(rows(roster.notPlayingTitle)).toHaveLength(3);
  });

  it('draws the filling group with its free places and what it needs', () => {
    mount({
      event: detail({ accepted_count: 7, reserve_count: 3 }),
      roster: [...four(), waiting(5, 1), waiting(6, 2), waiting(7, 3)]
    });
    const group = screen.getByRole('region', { name: 'Group 2' });
    expect(within(group).getByText('Needs 1 more')).toBeTruthy();
    expect(within(group).queryByText(/Average/)).toBeNull();
    expect(rows('Group 2')).toHaveLength(4);
    expect(rows('Group 2')[3]!.textContent).toBe(en.matches.detail.free);
    expect(screen.queryByRole('heading', { name: roster.reserveTitle })).toBeNull();
    // The players of the filling group are not a reserve queue.
    expect(screen.getByText(/ · 4 playing$/)).toBeTruthy();
    expect(screen.queryByText(/reserve$/)).toBeNull();
  });

  it('counts no reserve when the players could not be read', () => {
    mount({ event: detail({ accepted_count: 6, reserve_count: 2 }), roster: null });
    expect(screen.getByText(/ · 4 playing$/)).toBeTruthy();
  });

  it("highlights the caller as You and keeps the caller's own initials", () => {
    mount({ registration: accepted(2), roster: four() });
    expect(screen.getByText(roster.you)).toBeTruthy();
    expect(screen.queryByText('Player 2')).toBeNull();
    expect(screen.getByText('P2').getAttribute('aria-hidden')).toBe('true');
  });

  it.each([
    ['en', en, '3.50'],
    ['es', es, '3,50'],
    ['pt-BR', pt, '3,50']
  ] as const)('reads each level and names the page in %s', (locale, tree, level) => {
    mount({}, locale);
    expect(
      screen.getByRole('heading', { level: 1, name: tree.matches.players.title })
    ).toBeTruthy();
    expect(
      screen.getAllByText(tree.home.nextMatch.spokenLevel.replace('{{level}}', level))
    ).toHaveLength(4);
  });

  it('shows no average in a friendly match or with a missing level', () => {
    const view = mount({ event: detail({ event_type: 'friendly' }) });
    expect(screen.queryByText(/Average/)).toBeNull();
    view.rerender(element({ roster: [...four().slice(0, 3), player(4, { display_level: null })] }));
    expect(screen.queryByText(/Average/)).toBeNull();
  });

  it('keeps players with the same name, or without name or level', () => {
    mount({
      roster: [
        player(1, { display_name: 'Ana' }),
        player(2, { display_name: 'Ana' }),
        player(3, { display_name: null, display_level: null }),
        player(4)
      ]
    });
    expect(screen.getAllByText('Ana')).toHaveLength(2);
    expect(screen.getByText(roster.playerFallback)).toBeTruthy();
    expect(rows('Group 1')).toHaveLength(4);
  });

  it('lists forty players in ten groups', () => {
    mount({
      event: detail({ accepted_count: 40, playing_count: 40 }),
      roster: Array.from({ length: 40 }, (_, index) => player(index + 1))
    });
    expect(screen.getAllByRole('listitem')).toHaveLength(40);
    expect(screen.getByRole('list', { name: 'Group 10' })).toBeTruthy();
  });

  it('notes set pairs for the players of the match and its organizer only', () => {
    const paired = four().map((entry, index) => ({
      ...entry,
      planned_team: index < 2 ? ('team_a' as const) : ('team_b' as const)
    }));
    const view = mount({ roster: paired, registration: accepted(1) });
    expect(screen.getAllByText(en.matches.results.teams.team_a)).toHaveLength(2);
    view.rerender(element({ roster: paired }));
    expect(screen.queryByText(en.matches.results.teams.team_a)).toBeNull();
    view.rerender(element({ roster: paired, management: organizer() }));
    expect(screen.getAllByText(en.matches.results.teams.team_b)).toHaveLength(2);
  });
});

describe('players page states', () => {
  it('says when nobody is registered', () => {
    mount({ event: detail({ accepted_count: 0, playing_count: 0 }), roster: [] });
    expect(screen.getByRole('heading', { name: copy.emptyTitle })).toBeTruthy();
    expect(screen.queryAllByRole('list')).toHaveLength(0);
    expect(screen.getByText(/^Sat, Sep 28, 10:30\sAM.* · 0 playing$/)).toBeTruthy();
  });

  it('offers a retry when the players could not be read', async () => {
    const retry = vi.fn<() => void>();
    mount({ roster: null, onRetry: retry });
    expect(
      screen.getByRole('heading', { name: en.matches.detail.playersUnavailable })
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: en.loadError.retry }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('shows the screen of match detail for a match that cannot be read', () => {
    const view = mount({ event: null });
    expect(screen.getByText(en.matches.unavailable)).toBeTruthy();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    view.rerender(element({ event: null, loadError: true }));
    expect(screen.getByRole('heading', { level: 1, name: en.matches.error })).toBeTruthy();
    expect(screen.getByRole('link', { name: en.matches.back })).toBeTruthy();
  });

  it('shows no players of a cancelled match', () => {
    mount({ event: detail({ status: 'cancelled' }) });
    expect(
      screen.getByRole('heading', { name: en.matches.detail.statusTitles.cancelled })
    ).toBeTruthy();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it("says when the caller's place or the organizer's players could not be read", () => {
    mount({ registration: null, registrationError: true });
    expect(
      screen.getByRole('heading', { name: en.matchRegistration.loadError.title })
    ).toBeTruthy();
    cleanup();
    mount({ management: organizer(), managementError: true });
    expect(screen.getByRole('alert').textContent).toBe(en.matches.management.errors.unavailable);
  });

  it('keeps itself fresh with the scope of the match', () => {
    mount();
    expect(mocks.refresh).toHaveBeenCalledWith({ scope: `registration:${EVENT_ID}` });
  });
});

describe('group links', () => {
  const two = () => ({
    event: detail({ accepted_count: 8, playing_count: 8 }),
    roster: [...four(), ...four(5)]
  });

  it('moves focus to the title of the group in the address, once', () => {
    const view = mount({ ...two(), hash: 'group-2' });
    const title = screen.getByRole('heading', { name: 'Group 2' });
    expect(document.activeElement).toBe(title);
    title.blur();
    view.rerender(element({ ...two(), hash: 'group-2' }));
    expect(document.activeElement).toBe(document.body);
  });

  it('waits for the players when they arrive later', () => {
    const view = mount({ ...two(), roster: null, hash: 'group-2' });
    view.rerender(element({ ...two(), hash: 'group-2' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Group 2' }));
  });

  it.each(['group-9', 'match-management-heading', ''])('leaves the page alone for "%s"', (hash) => {
    mount({ ...two(), hash });
    expect(document.activeElement).toBe(document.body);
  });
});

describe('organizer removal', () => {
  const managed = () => ({
    management: organizer(),
    registration: accepted(1),
    managementParticipants: four().map((entry) => participant(entry.accepted_order))
  });

  it('offers removal for every other player and to nobody but the organizer', () => {
    const view = mount(managed());
    expect(actionsFor('Player 2')).toBeTruthy();
    expect(actionsFor(roster.you)).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(3);
    view.rerender(element({ registration: accepted(1) }));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it.each([
    ['the own place is unknown', { registration: null }],
    ['the organizer has no registration', { registration: { state: 'none' as const } }],
    [
      'removal is not allowed',
      {
        management: makeMatchManagement({
          actions: {
            ...organizer().actions,
            remove: { allowed: false, reason: 'closed' }
          }
        })
      }
    ]
  ])('offers no removal while %s', (_case, extra) => {
    mount({ ...managed(), ...extra });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('stops removal at the cutoff', () => {
    mount({ ...managed(), event: detail({ registration_cutoff_at: '2000-01-01T00:00:00.000Z' }) });
    expect(actionsFor('Player 2')!.hasAttribute('disabled')).toBe(true);
  });

  it('stops removal once a refresh passes the cutoff on an open page', () => {
    const view = render(element(managed()));
    expect(actionsFor('Player 2')!.hasAttribute('disabled')).toBe(false);
    view.rerender(element({ ...managed(), event: detail({ as_of: '2030-09-28T09:00:01.000Z' }) }));
    expect(actionsFor('Player 2')!.hasAttribute('disabled')).toBe(true);
  });

  it('lists players who must reconfirm apart, outside any group, with the action', () => {
    mount({
      ...managed(),
      event: detail({ accepted_count: 1, playing_count: 0, reconfirmation_required_count: 1 }),
      roster: [],
      managementParticipants: [
        participant(9, {
          participation: null,
          required_generation: 2,
          confirmed_generation: 1
        })
      ]
    });
    const section = screen.getByRole('region', { name: roster.awaitingTitle });
    expect(within(section).getByText('Player 9')).toBeTruthy();
    expect(within(section).getByText(roster.awaitingStatus)).toBeTruthy();
    expect(screen.getByText(roster.awaitingNote)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Group/ })).toBeNull();
    expect(actionsFor('Player 9')).toBeTruthy();
  });

  it('removes with a reason through the same dialog and keeps focus on the page', async () => {
    mocks.remove.mockResolvedValue({ status: 'ok' });
    const view = mount(managed());
    mocks.invalidate.mockImplementation(async () => {
      view.rerender(
        element({
          ...managed(),
          roster: four().filter((entry) => entry.accepted_order !== 2),
          managementParticipants: managed().managementParticipants.filter(
            (entry) => entry.accepted_order !== 2
          )
        })
      );
    });
    await userEvent.click(actionsFor('Player 2')!);
    await userEvent.click(
      await screen.findByRole('menuitem', { name: en.matches.management.remove })
    );
    await screen.findByRole('dialog');
    await userEvent.type(
      screen.getByRole('textbox', { name: en.matches.management.reason }),
      'Injury'
    );
    await userEvent.click(screen.getByRole('button', { name: en.matches.management.remove }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mocks.remove).toHaveBeenCalledWith({
      data: expect.objectContaining({
        event_id: EVENT_ID,
        attempt_id: 'attempt-2',
        target_user_id: 'user-2',
        reason: 'Injury'
      })
    });
    expect(screen.queryByText('Player 2')).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
    );
  });
});
