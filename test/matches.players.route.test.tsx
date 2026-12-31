/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider
} from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import { makeMatchDetail } from './helpers/match-fixtures';
import { makeMatchManagement } from './helpers/match-management-capabilities';

const mocks = vi.hoisted(() => ({
  event: vi.fn<() => Promise<unknown>>(),
  roster: vi.fn<() => Promise<unknown>>(),
  management: vi.fn<() => Promise<unknown>>()
}));
vi.mock('../src/features/matches/matches.functions', () => ({ getMatchEvent: mocks.event }));
vi.mock('../src/features/matches/match-registration.functions', () => ({
  getMyMatchRegistration: async () => ({ status: 'ok', registration: { state: 'none' } }),
  listMatchEventRegistrations: mocks.roster,
  listMatchEventRegistrationRequests: async () => ({ status: 'unavailable' }),
  submitMatchRegistration: async () => ({ status: 'error', code: 'unavailable' }),
  decideMatchRegistration: async () => ({ status: 'error', code: 'unavailable' })
}));
vi.mock('../src/features/matches/match-management.functions', () => ({
  getMatchEventManagement: mocks.management,
  listMatchEventManagementParticipants: async () => ({ status: 'error' })
}));
vi.mock('../src/features/matches/match-invitation.functions', () => ({
  getMyMatchInvitation: async () => ({ status: 'unavailable' }),
  respondToMatchInvitation: async () => ({ status: 'unavailable' })
}));
vi.mock('../src/features/matches/match-result.routes', () => ({
  loadMatchResultProposals: async () => ({
    proposals: [],
    proposalsError: false,
    proposalsForbidden: false
  }),
  loadResultCorrections: async () => undefined
}));
vi.mock('../src/features/player/player.functions', () => ({
  getMyPlayerProfile: async () => ({ display_level: 3.5 })
}));
vi.mock('../src/features/community/community.functions', () => ({
  getPublicCommunity: async () => null,
  getMyMembershipTimeline: async () => ({ intervals: [] })
}));
vi.mock('../src/lib/use-route-refresh', () => ({
  useRouteRefresh: () => ({ refreshNow: () => {} })
}));

import { Route as DetailRoute } from '../src/routes/_protected.matches.$eventId';
import { Route as PlayersRoute } from '../src/routes/_protected.matches.$eventId.players';

const EVENT_ID = '00000000-0000-4000-8000-000000000001';

/* oxlint-disable typescript/no-unsafe-type-assertion -- the options the generated tree passes are untyped there too */
/** The two real routes, placed in a tree as the generated one places them. */
function open(path: string) {
  const root = createRootRoute();
  const signedIn = createRoute({ getParentRoute: () => root, id: '_protected' });
  const detail = DetailRoute.update({
    id: '/matches/$eventId',
    path: '/matches/$eventId',
    getParentRoute: () => signedIn
  } as never);
  const players = PlayersRoute.update({
    id: '/players',
    path: '/players',
    getParentRoute: () => detail
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([signedIn.addChildren([detail.addChildren([players])])]),
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultPreload: 'intent'
  });
  render(
    <I18nextProvider i18n={createI18n('en')}>
      <RouterProvider router={router as never} />
    </I18nextProvider>
  );
  return router;
}
/* oxlint-enable typescript/no-unsafe-type-assertion */

beforeEach(() => {
  window.scrollTo = () => undefined;
  mocks.management.mockResolvedValue({ status: 'error' });
  const starts = Date.now() + 86_400_000;
  mocks.event.mockResolvedValue({
    status: 'ok',
    event: makeMatchDetail({
      event_id: EVENT_ID,
      starts_at: new Date(starts).toISOString(),
      registration_cutoff_at: new Date(starts - 3_600_000).toISOString(),
      as_of: new Date().toISOString(),
      accepted_count: 8,
      playing_count: 8,
      reserve_count: 0,
      reconfirmation_required_count: 0
    })
  });
  mocks.roster.mockResolvedValue({
    status: 'ok',
    entries: Array.from({ length: 8 }, (_, index) => ({
      accepted_order: index + 1,
      display_name: `Player${index + 1} Surname`,
      display_level: 3.5,
      is_provisional: false,
      participation: 'playing',
      registration_source: 'member',
      group_number: Math.floor(index / 4) + 1,
      reserve_position: null
    }))
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('players route', () => {
  it.each([
    [en.matches.detail.allPlayers, ''],
    ['Group 2', 'group-2']
  ])('opens from "%s" without reading the roster again', async (link, hash) => {
    const router = open(`/matches/${EVENT_ID}`);
    await userEvent.click(await screen.findByRole('link', { name: link }));
    expect(
      await screen.findByRole('heading', { level: 1, name: en.matches.players.title })
    ).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/matches/${EVENT_ID}/players`);
    expect(router.state.location.hash).toBe(hash);
    // Only a group link moves focus, to the title of its group.
    const title = screen.getByRole('heading', { name: 'Group 2' });
    expect(document.activeElement === title).toBe(hash !== '');
    expect(screen.getByText('Player8 Surname')).toBeTruthy();
    expect(mocks.roster).toHaveBeenCalledOnce();
    expect(mocks.event).toHaveBeenCalledOnce();
  });

  it('opens by address, and goes back to the match', async () => {
    const router = open(`/matches/${EVENT_ID}/players`);
    await userEvent.click(await screen.findByRole('link', { name: en.matches.players.back }));
    await screen.findByRole('link', { name: en.matches.detail.allPlayers });
    expect(router.state.location.pathname).toBe(`/matches/${EVENT_ID}`);
  });

  it('tells the organizer on match detail that their player list failed to load', async () => {
    mocks.management.mockResolvedValue({
      status: 'ok',
      value: makeMatchManagement({ is_organizer: true })
    });
    open(`/matches/${EVENT_ID}`);
    const title = await screen.findByRole('heading', {
      name: en.matches.management.errors.unavailable
    });
    expect(title.closest('[role="alert"]')).toBeTruthy();
  });

  it('gives the screen of match detail when the match cannot be read', async () => {
    mocks.event.mockResolvedValue({ status: 'unavailable' });
    mocks.roster.mockResolvedValue({ status: 'unavailable' });
    open(`/matches/${EVENT_ID}/players`);
    expect(await screen.findByText(en.matches.unavailable)).toBeTruthy();
  });
});
