import { describe, expect, it, vi } from 'vitest';
import { makeMatchDetail } from './helpers/match-fixtures';

const mocks = vi.hoisted(() => ({
  loader: null as (() => Promise<unknown>) | null,
  event: vi.fn<() => Promise<unknown>>(),
  amendments: vi.fn<() => Promise<unknown>>(async () => ({ status: 'ok', value: [] })),
  resolutions: vi.fn<() => Promise<unknown>>(async () => ({ status: 'ok', value: [] })),
  capability: vi.fn<(input: unknown) => Promise<boolean>>(async () => true)
}));

vi.mock('@tanstack/react-router', () => ({
  createFileRoute:
    () => (options: { loader: (context: { params: { eventId: string } }) => Promise<unknown> }) => {
      mocks.loader = () =>
        options.loader({ params: { eventId: '11111111-1111-4111-8111-111111111111' } });
      return {};
    }
}));
vi.mock('../src/features/matches/RecordMatchResultPage', () => ({
  RecordMatchResultPage: vi.fn<() => void>()
}));
vi.mock('../src/features/matches/matches.functions', () => ({ getMatchEvent: mocks.event }));
vi.mock('../src/features/matches/match-management.functions', () => ({
  getMatchEventManagement: async () => ({ status: 'ok', value: null }),
  listMatchEventManagementParticipants: async () => ({ status: 'ok', value: [] })
}));
vi.mock('../src/features/matches/match-registration.functions', () => ({
  listMatchEventRegistrations: async () => ({ status: 'ok', entries: [] })
}));
vi.mock('../src/features/matches/match-result.functions', () => ({
  getMatchEventResultProposals: async () => ({ status: 'ok', value: [] })
}));

vi.mock('../src/features/matches/result-amendment.functions', () => ({
  getResultAmendments: mocks.amendments,
  getResultDisputeResolutions: mocks.resolutions
}));
vi.mock('../src/features/result-repairs/repair.functions', () => ({
  getResultAdminCapability: mocks.capability
}));
vi.mock('../src/features/player/player.functions', () => ({
  getMyPlayerProfile: async () => null
}));

import '../src/routes/_protected.matches.$eventId.record';

describe('record result route loader', () => {
  it.each([{ status: 'error', code: 'unavailable' }, { status: 'unavailable' }, null])(
    'marks a non-ok event result %j as a load error',
    async (event) => {
      mocks.event.mockResolvedValueOnce(event);
      if (!mocks.loader) throw new Error('Missing loader');
      expect(await mocks.loader()).toMatchObject({ event: null, loadError: true });
    }
  );

  it('reads corrections with the event, and only the admin capability after it', async () => {
    const event = makeMatchDetail();
    let resolveEvent: (value: unknown) => void = () => {};
    mocks.event.mockReturnValueOnce(new Promise((resolve) => (resolveEvent = resolve)));
    mocks.amendments.mockClear();
    mocks.resolutions.mockClear();
    mocks.capability.mockClear();
    if (!mocks.loader) throw new Error('Missing loader');
    const loading = mocks.loader();
    expect(mocks.amendments).toHaveBeenCalledTimes(1);
    expect(mocks.resolutions).toHaveBeenCalledTimes(1);
    expect(mocks.capability).not.toHaveBeenCalled();
    resolveEvent({ status: 'ok', event });
    expect(await loading).toMatchObject({ corrections: { isAdmin: true } });
    expect(mocks.capability).toHaveBeenCalledWith({
      data: { community_id: event.community_id }
    });
  });

  it('preserves a successfully loaded event without a load error', async () => {
    const event = makeMatchDetail();
    mocks.event.mockResolvedValueOnce({ status: 'ok', event });
    if (!mocks.loader) throw new Error('Missing loader');
    expect(await mocks.loader()).toMatchObject({ event, loadError: false });
  });
});
