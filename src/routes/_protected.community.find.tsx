import { createFileRoute, redirect } from '@tanstack/react-router';

// The switcher links here. Until the page of its own exists, onboarding's community step serves.
export const Route = createFileRoute('/_protected/community/find')({
  validateSearch: (search: Record<string, unknown>): { view?: 'create' } =>
    search.view === 'create' ? { view: 'create' } : {},
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/onboarding/community', search, replace: true });
  }
});
