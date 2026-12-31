import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ detail: vi.fn<(...args: unknown[]) => Promise<unknown>>() }));
vi.mock('../src/features/statistics/statistics-history.functions', () => ({
  getStatisticsGroupDetail: mocks.detail
}));
import { Route } from '../src/routes/_protected.matches.$eventId.groups.$groupId';

const eventId = '11111111-1111-4111-8111-111111111111';
const groupId = '22222222-2222-4222-8222-222222222222';
type Loader = (context: {
  params: { eventId: string; groupId: string };
  context: { locale: string };
  parentMatchPromise: Promise<{ loaderData?: unknown }>;
}) => Promise<unknown>;
function hasLoader(route: unknown): route is { options: { loader: Loader } } {
  const options =
    typeof route === 'object' && route !== null ? Reflect.get(route, 'options') : null;
  return (
    typeof options === 'object' &&
    options !== null &&
    typeof Reflect.get(options, 'loader') === 'function'
  );
}
/** What the match route has read: by default nothing about any result. */
const match = (overrides: object = {}) => ({
  event: { as_of: '2026-10-04T12:00:00Z' },
  proposals: [],
  corrections: { amendments: [], resolutions: [] },
  ...overrides
});
function loader(parent: unknown = match()) {
  if (!hasLoader(Route)) throw new Error('Missing group loader');
  const { loader: load } = Route.options;
  return (context: Omit<Parameters<Loader>[0], 'parentMatchPromise'>) =>
    load({ ...context, parentMatchPromise: Promise.resolve({ loaderData: parent }) });
}
const proposal = {
  proposal_id: groupId,
  version: 1,
  status: 'disputed',
  ranked_blocked: null,
  review_deadline_at: '2026-10-03T12:00:00Z'
};
const voided = {
  decision: 'void',
  resolution_kind: 'first_confirmation',
  proposal_id: groupId,
  candidate_version: 1
};

describe('confirmed group route loader', () => {
  it('validates IDs and loads confirmed group detail', async () => {
    mocks.detail.mockResolvedValueOnce({ status: 'ok', value: { event_id: eventId } });
    expect(await loader()({ params: { eventId, groupId }, context: { locale: 'es' } })).toEqual({
      result: { status: 'ok', value: { event_id: eventId } },
      locale: 'es'
    });
    expect(mocks.detail).toHaveBeenCalledWith({ data: { eventId, groupId } });
  });
  it('returns not found for malformed identifiers and missing groups', async () => {
    mocks.detail.mockClear();
    await expect(
      loader()({ params: { eventId: 'bad', groupId }, context: { locale: 'en' } })
    ).rejects.toMatchObject({ isNotFound: true });
    expect(mocks.detail).not.toHaveBeenCalled();
    mocks.detail.mockResolvedValueOnce({ status: 'error', code: 'STATISTICS_NOT_FOUND' });
    await expect(
      loader()({ params: { eventId, groupId }, context: { locale: 'en' } })
    ).rejects.toMatchObject({ isNotFound: true });
  });
  it('opens the report of a voided result the server no longer serves', async () => {
    mocks.detail.mockResolvedValueOnce({ status: 'error', code: 'STATISTICS_NOT_FOUND' });
    const parent = match({
      proposals: [proposal],
      corrections: { amendments: [], resolutions: [voided] }
    });
    expect(
      await loader(parent)({ params: { eventId, groupId }, context: { locale: 'en' } })
    ).toMatchObject({ result: { status: 'error', code: 'STATISTICS_NOT_FOUND' } });
  });
  it.each([
    ['a result that was not voided', match({ proposals: [proposal] })],
    ['a viewer who cannot read the results', match()],
    ['an unreadable match', match({ event: null, proposals: [proposal] })]
  ])('stays not found for %s', async (_case, parent) => {
    mocks.detail.mockResolvedValueOnce({ status: 'error', code: 'STATISTICS_NOT_FOUND' });
    await expect(
      loader(parent)({ params: { eventId, groupId }, context: { locale: 'en' } })
    ).rejects.toMatchObject({ isNotFound: true });
  });
  it.each([
    ['the match', { failed: true }],
    ['the results', { proposalsError: true }],
    ['the corrections', { corrections: { amendmentsError: true } }]
  ])('offers a retry when %s could not be read for a missing report', async (_read, failure) => {
    mocks.detail.mockResolvedValueOnce({ status: 'error', code: 'STATISTICS_NOT_FOUND' });
    expect(
      await loader(match(failure))({ params: { eventId, groupId }, context: { locale: 'en' } })
    ).toMatchObject({ result: { status: 'error', code: 'STATISTICS_UNAVAILABLE' } });
  });
  it('keeps the page for a viewer who sees the match but not its results', async () => {
    mocks.detail.mockResolvedValueOnce({ status: 'error', code: 'STATISTICS_NOT_FOUND' });
    expect(
      await loader(match({ proposalsForbidden: true }))({
        params: { eventId, groupId },
        context: { locale: 'en' }
      })
    ).toMatchObject({ result: { status: 'error', code: 'STATISTICS_NOT_FOUND' } });
  });
  it('retains typed unavailable state on reader failure', async () => {
    mocks.detail.mockRejectedValueOnce(new Error('offline'));
    expect(
      await loader()({ params: { eventId, groupId }, context: { locale: 'en' } })
    ).toMatchObject({ result: { status: 'error', code: 'STATISTICS_UNAVAILABLE' } });
  });
});
