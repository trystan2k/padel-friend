import { useRouter } from '@tanstack/react-router';
import { useAuthoritativeRefresh } from './use-authoritative-refresh';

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
    // `sync`: without it the call resolves while the loaders still run, so the next read cancels
    // them, and a read slower than the cadence never reaches the screen.
    refresh: () => router.invalidate({ sync: true })
  });
}
