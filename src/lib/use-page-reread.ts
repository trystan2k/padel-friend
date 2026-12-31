import { useRouter } from '@tanstack/react-router';
import { isPageRereadHeld, SKIPPED } from './authoritative-refresh';
import { refreshRoute } from './refresh-route';
import { useAuthoritativeRefresh } from './use-authoritative-refresh';

/**
 * The route reader of every signed-in page, so that a page without its own reader is read again
 * too. Readers asking in the same turn share one route read.
 */
export function usePageReread() {
  const router = useRouter();
  useAuthoritativeRefresh({
    scope: 'page',
    route: true,
    refresh: async () => (isPageRereadHeld() ? SKIPPED : refreshRoute(router))
  });
}
