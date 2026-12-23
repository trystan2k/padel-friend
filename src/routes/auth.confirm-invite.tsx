import { createFileRoute } from '@tanstack/react-router';
import { InviteConfirmation } from '../features/auth/InviteConfirmation';
import { getInviteConfirmation } from '../features/auth/invite-confirmation.functions';

export const Route = createFileRoute('/auth/confirm-invite')({
  // Only picks the wording; which link gets verified comes from the signed pending cookie.
  validateSearch: (search: Record<string, unknown>): { kind?: 'signup' } =>
    search.kind === 'signup' ? { kind: 'signup' } : {},
  loader: () => getInviteConfirmation(),
  head: () => ({ meta: [{ name: 'referrer', content: 'same-origin' }] }),
  component: ConfirmationRoute
});

function ConfirmationRoute() {
  return <InviteConfirmation confirmation={Route.useLoaderData()} kind={Route.useSearch().kind} />;
}
