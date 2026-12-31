import { useRouter } from '@tanstack/react-router';
import { useAuthoritativeRefresh } from './use-authoritative-refresh';
import { refreshRoute } from './refresh-route';

/**
 * Authoritative refresh for loader-backed surfaces: invalidating the router re-runs the route's
 * authorized loaders, so children never keep an old loader seed.
 */
export function useRouteRefresh({
  scope,
  enabled = true,
  intervalMs
}: {
  scope: string;
  enabled?: boolean;
  /** Defaults to the loop's own cadence. */
  intervalMs?: number;
}) {
  const router = useRouter();
  return useAuthoritativeRefresh({
    scope,
    enabled,
    intervalMs,
    refresh: () => refreshRoute(router)
  });
}
