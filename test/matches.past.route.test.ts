import { describe, expect, it, vi } from 'vitest';

type Loaded = { data: { list: { lost?: boolean } } };
type Options = {
  loader: (args: { deps: object; context: { authUserId: string } }) => Promise<Loaded>;
};
const mocks = vi.hoisted(() => ({
  history: vi.fn<() => Promise<unknown>>(),
  reviews: vi.fn<() => Promise<unknown>>(),
  routes: {} as { past?: Options }
}));
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: Options) => {
    mocks.routes.past = options;
    return { options };
  }
}));
vi.mock('../src/features/matches/load-matches', () => ({
  loadMatches: async () => ({ chrome: null, list: { filters: { community_id: null } } })
}));
vi.mock('../src/features/matches/MatchesPage', () => ({ MatchesPage: () => null }));
vi.mock('../src/features/statistics/statistics-history.functions', () => ({
  getStatisticsHistory: mocks.history
}));
vi.mock('../src/features/matches/result-review-queue.functions', () => ({
  getResultsToReview: mocks.reviews
}));
import '../src/routes/_protected.matches.past';

const load = () => mocks.routes.past!.loader({ deps: {}, context: { authUserId: 'player-1' } });

// A lost mark is what makes the page keep history, reviews and the list it showed before.
describe('Past route read', () => {
  it.each(['history', 'reviews'] as const)('is lost when only %s got no response', async (read) => {
    mocks.history.mockResolvedValue({ status: 'ok' });
    mocks.reviews.mockResolvedValue({ status: 'ok' });
    mocks[read].mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await load()).data.list.lost).toBe(true);
  });
  it('is not lost when the server answered with an error', async () => {
    mocks.history.mockRejectedValue(new Error('OPERATION_FAILED'));
    mocks.reviews.mockResolvedValue({ status: 'ok' });
    expect((await load()).data.list.lost).toBeUndefined();
  });
});
