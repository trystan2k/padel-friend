import { createFileRoute } from '@tanstack/react-router';
import { InviteConfirmation } from '../features/auth/InviteConfirmation';
import { getInviteConfirmation } from '../features/auth/invite-confirmation.functions';
import { optionalReturnPath } from '../features/auth/return-path';

export const Route = createFileRoute('/auth/confirm-invite')({
  // Wording and navigation hints only; which link gets verified, and where it leads, come from
  // the signed pending cookie.
  validateSearch: (
    search: Record<string, unknown>
  ): { kind?: 'signup'; retry?: boolean; next?: string } =>
    search.kind === 'signup'
      ? {
          kind: 'signup',
          ...(search.retry === '1' ? { retry: true } : {}),
          ...optionalReturnPath(search.next)
        }
      : {},
  loader: () => getInviteConfirmation(),
  head: () => ({ meta: [{ name: 'referrer', content: 'same-origin' }] }),
  component: ConfirmationRoute
});

function ConfirmationRoute() {
  // The router merges the raw search back into the validated one, so narrow it again.
  const search = Route.useSearch();
  const kind = search.kind === 'signup' ? 'signup' : undefined;
  return (
    <InviteConfirmation
      confirmation={Route.useLoaderData()}
      kind={kind}
      next={optionalReturnPath(search.next).next}
      retry={search.retry}
    />
  );
}
