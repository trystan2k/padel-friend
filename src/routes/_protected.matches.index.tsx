import { createFileRoute } from '@tanstack/react-router';
import { loadMatches } from '../features/matches/load-matches';
import { MatchesPage } from '../features/matches/MatchesPage';
import { parseMatchesSearch } from '../features/matches/matches-search';

export const Route = createFileRoute('/_protected/matches/')({
  validateSearch: parseMatchesSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadMatches('available', deps),
  component: () => <MatchesPage entry="available" data={Route.useLoaderData()} />
});
