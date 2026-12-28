import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAuthenticatedClient: vi.fn<() => Promise<unknown>>(),
  readResultsToReview: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getClaims: vi.fn<() => Promise<unknown>>()
}));

type Handler = (context: { data: unknown }) => Promise<unknown>;
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    validator: (validate: (value: unknown) => unknown) => ({
      handler: (handler: Handler) => async (request: { data: unknown }) =>
        handler({ data: validate(request.data) })
    })
  })
}));
vi.mock('../src/features/auth/auth.server', () => ({
  requireAuthenticatedClient: mocks.requireAuthenticatedClient
}));
vi.mock('../src/features/matches/result-review-queue.server', () => ({
  readResultsToReview: mocks.readResultsToReview
}));

import { getResultsToReview } from '../src/features/matches/result-review-queue.functions';

const USER = '00000000-0000-4000-8000-0000000000a1';
const COMMUNITY = '00000000-0000-4000-8000-00000000000a';

beforeEach(() => {
  mocks.readResultsToReview.mockReset();
  mocks.getClaims.mockReset();
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: USER } }, error: null });
  mocks.requireAuthenticatedClient.mockReset();
  mocks.requireAuthenticatedClient.mockResolvedValue({
    client: { auth: { getClaims: mocks.getClaims } },
    userId: USER
  });
});

describe('getResultsToReview', () => {
  it('reads for the verified caller and the validated community', async () => {
    mocks.readResultsToReview.mockResolvedValue({ status: 'unavailable' });
    await expect(getResultsToReview({ data: { community_id: COMMUNITY } })).resolves.toEqual({
      status: 'unavailable'
    });
    expect(mocks.readResultsToReview).toHaveBeenCalledWith(expect.anything(), USER, COMMUNITY);
  });

  it.each([
    ['an auth error', { data: null, error: new Error('x') }],
    ['missing claims', { data: { claims: {} }, error: null }],
    ['an anonymous identity', { data: { claims: { sub: USER, is_anonymous: true } }, error: null }]
  ])('rejects %s without reading', async (_name, claims) => {
    mocks.getClaims.mockResolvedValue(claims);
    await expect(getResultsToReview({ data: { community_id: null } })).rejects.toThrow(
      'UNAUTHENTICATED'
    );
    expect(mocks.readResultsToReview).not.toHaveBeenCalled();
  });
});
