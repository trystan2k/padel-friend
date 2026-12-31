import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useClearHeld } from '../components/RefreshStatusProvider';
import { isPageRereadHeld, SKIPPED } from './authoritative-refresh';
import { refreshRoute } from './refresh-route';
import { useAuthoritativeRefresh } from './use-authoritative-refresh';
import { usePageAddress } from './use-page-address';

/**
 * The route reader of every signed-in page, so that a page without its own reader is read again
 * too. Readers asking in the same turn share one route read. Its status is that of the page at this
 * address: the next page starts clean.
 */
export function usePageReread() {
  const router = useRouter();
  const address = usePageAddress();
  const clearHeld = useClearHeld();
  useEffect(() => {
    if (address !== undefined) clearHeld?.();
  }, [clearHeld, address]);
  useAuthoritativeRefresh({
    scope: `page:${address}`,
    route: true,
    refresh: async () => (isPageRereadHeld() ? SKIPPED : refreshRoute(router))
  });
}
