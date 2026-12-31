import { useRouter, useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useClearHeld } from '../components/RefreshStatusProvider';
import { isPageRereadHeld, SKIPPED } from './authoritative-refresh';
import { refreshRoute } from './refresh-route';
import { useAuthoritativeRefresh } from './use-authoritative-refresh';

/**
 * The route reader of every signed-in page, so that a page without its own reader is read again
 * too. Readers asking in the same turn share one route read. Its status is that of the page at this
 * address: the next page starts clean.
 */
export function usePageReread() {
  const router = useRouter();
  const href = useRouterState({
    select: (state) => (state.resolvedLocation ?? state.location).href
  });
  const clearHeld = useClearHeld();
  useEffect(() => {
    if (href) clearHeld?.();
  }, [clearHeld, href]);
  useAuthoritativeRefresh({
    scope: `page:${href}`,
    route: true,
    refresh: async () => (isPageRereadHeld() ? SKIPPED : refreshRoute(router))
  });
}
