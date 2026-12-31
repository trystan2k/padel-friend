/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter
} from '@tanstack/react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keepPageOnLostRead } from '../src/lib/keep-page-on-lost-read';
import { refreshRoute } from '../src/lib/refresh-route';
import { Route as MatchRoute } from '../src/routes/_protected.matches.$eventId';
import { Route as GroupRoute } from '../src/routes/_protected.matches.$eventId.groups.$groupId';
import { Route as RecordRoute } from '../src/routes/_protected.matches.$eventId.record';
import { makeMatchManagement } from './helpers/match-management-capabilities';

type Read = (...args: unknown[]) => Promise<unknown>;
const mocks = vi.hoisted(() => ({
  event: vi.fn<Read>(),
  management: vi.fn<Read>(),
  participants: vi.fn<Read>(),
  roster: vi.fn<Read>(),
  proposals: vi.fn<Read>(),
  amendments: vi.fn<Read>(),
  report: vi.fn<Read>()
}));

vi.mock('../src/features/matches/matches.functions', () => ({ getMatchEvent: mocks.event }));
vi.mock('../src/features/matches/match-management.functions', () => ({
  getMatchEventManagement: mocks.management,
  listMatchEventManagementParticipants: mocks.participants
}));
vi.mock('../src/features/matches/match-registration.functions', () => ({
  getMyMatchRegistration: async () => ({ status: 'ok', registration: { state: 'none' } }),
  listMatchEventRegistrationRequests: async () => ({ status: 'empty' }),
  listMatchEventRegistrations: mocks.roster
}));
vi.mock('../src/features/matches/match-invitation.functions', () => ({
  getMyMatchInvitation: async () => ({ status: 'empty' })
}));
vi.mock('../src/features/matches/match-result.functions', () => ({
  getMatchEventResultProposals: mocks.proposals
}));
vi.mock('../src/features/matches/result-amendment.functions', () => ({
  getResultAmendments: mocks.amendments,
  getResultDisputeResolutions: async () => ({ status: 'ok', value: [] })
}));
vi.mock('../src/features/result-repairs/repair.functions', () => ({
  getResultAdminCapability: async () => false
}));
vi.mock('../src/features/player/player.functions', () => ({
  getMyPlayerProfile: async () => ({ user_id: 'me', display_level: 3 })
}));
vi.mock('../src/features/statistics/statistics-history.functions', () => ({
  getStatisticsGroupDetail: mocks.report
}));

const eventId = '00000000-0000-4000-8000-000000000001';
const lost = () => new TypeError('Failed to fetch');
const ok = (value: unknown) => ({ status: 'ok', value });
let read = 0;

/** Every read answers with facts that carry the number of the read they came from. */
function serve() {
  const stamp = () => read;
  mocks.event.mockImplementation(async () => ({
    status: 'ok',
    event: { event_id: eventId, community_id: 'c', as_of: `as-of-${stamp()}` }
  }));
  mocks.management.mockImplementation(async () =>
    ok(makeMatchManagement({ is_organizer: true, version: stamp() }))
  );
  mocks.participants.mockImplementation(async () => ok([`player-${stamp()}`]));
  mocks.roster.mockImplementation(async () => ({ status: 'empty' }));
  mocks.proposals.mockImplementation(async () => ok([`proposal-${stamp()}`]));
  mocks.amendments.mockImplementation(async () => ok([`amendment-${stamp()}`]));
}

/** A route's own loader, called as the router would. */
function loaderOf(route: { options: object }) {
  const loader: unknown = Reflect.get(route.options, 'loader');
  if (typeof loader !== 'function') throw new Error('route has no loader');
  return (context: object): Promise<unknown> => Reflect.apply(loader, undefined, [context]);
}

const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object') throw new Error('not loaded');
  return { ...value };
};

/** The real loader behind a route of its own, read once. */
async function mount(route: { options: object }) {
  const load = loaderOf(route);
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/match/$eventId',
    loader: ({ params }) => load({ params })
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [`/match/${eventId}`] })
  });
  keepPageOnLostRead(router);
  await router.load();
  return async () => {
    read += 1;
    await refreshRoute(router).catch(() => undefined);
    return record(router.state.matches.at(-1)?.loaderData);
  };
}

beforeEach(() => {
  read = 1;
  vi.resetAllMocks();
  vi.stubGlobal('scrollTo', () => undefined);
  serve();
});

const facts = (data: Record<string, unknown>) => ({
  event: record(data.event).as_of,
  proposals: data.proposals,
  amendments: record(data.corrections).amendments,
  version: record(data.eventManagement).version
});

const shownFirst = {
  event: 'as-of-1',
  proposals: ['proposal-1'],
  amendments: ['amendment-1'],
  version: 1
};

describe('a re-read of the match with one failed read', () => {
  it.each([
    ['the event', () => mocks.event.mockRejectedValue(lost())],
    ['the proposals', () => mocks.proposals.mockRejectedValue(lost())],
    ['the corrections', () => mocks.amendments.mockRejectedValue(lost())]
  ])('keeps the facts that belong together when %s cannot be read', async (_, fail) => {
    const reread = await mount(MatchRoute);
    fail();
    expect(facts(await reread())).toEqual(shownFirst);
  });

  it('keeps no facts over an event the server no longer shows', async () => {
    const reread = await mount(MatchRoute);
    mocks.event.mockResolvedValue({ status: 'unavailable' });
    mocks.proposals.mockRejectedValue(lost());
    expect((await reread()).event).toBeNull();
  });
});

describe('a re-read of the record page', () => {
  it('keeps what was typed against when one read fails', async () => {
    const reread = await mount(RecordRoute);
    mocks.roster.mockRejectedValue(lost());
    expect((await reread()).proposals).toEqual(['proposal-1']);
  });

  it.each([
    ['an unavailable event', () => mocks.event.mockResolvedValue({ status: 'unavailable' })],
    ['a lost session', () => mocks.event.mockRejectedValue(new Error('UNAUTHENTICATED'))]
  ])('lets %s win over a failed read', async (_, refuse) => {
    const reread = await mount(RecordRoute);
    refuse();
    mocks.roster.mockRejectedValue(lost());
    expect((await reread()).event).toBeNull();
  });
});

describe('the report of a group the server does not find', () => {
  const load = async (match: object) => {
    mocks.report.mockResolvedValue({ status: 'error', code: 'STATISTICS_NOT_FOUND' });
    return loaderOf(GroupRoute)({
      params: { eventId, groupId: eventId },
      context: { locale: 'en' },
      parentMatchPromise: Promise.resolve({
        loaderData: {
          event: { as_of: 'as-of-1' },
          proposals: [],
          proposalsForbidden: false,
          corrections: { amendments: [], resolutions: [] },
          ...match
        }
      })
    });
  };

  it.each([
    ['still shows values kept from before', { readKept: ['proposals'] }],
    ['shows a failed read', { readFailures: ['corrections'] }]
  ])('offers a retry when the match %s', async (_, match) => {
    await expect(load(match)).resolves.toMatchObject({
      result: { code: 'STATISTICS_UNAVAILABLE' }
    });
  });

  it('is missing when the match was read in full', async () => {
    await expect(load({})).rejects.toBeTruthy();
  });
});
