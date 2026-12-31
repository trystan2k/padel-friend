import { useRouter } from '@tanstack/react-router';
import { useAuthoritativeRefresh } from './use-authoritative-refresh';
import { refreshRoute } from './refresh-route';
import { usePageAddress } from './use-page-address';

/**
 * Authoritative refresh for loader-backed surfaces: invalidating the router re-runs the route's
 * authorized loaders, so children never keep an old loader seed.
 */
export function useRouteRefresh({ scope, enabled = true }: { scope: string; enabled?: boolean }) {
  const router = useRouter();
  const address = usePageAddress();
  return useAuthoritativeRefresh({
    scope: `${scope}@${address}`,
    enabled,
    route: true,
    refresh: () => refreshRoute(router)
  });
}
