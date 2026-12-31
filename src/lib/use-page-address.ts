import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useCallback, useSyncExternalStore } from 'react';

type AddressSource = Partial<Pick<AnyRouter, 'state' | 'subscribe'>> | null;

/**
 * The address of the page on screen, without the hash. Part of the scope of a route reader that
 * stays mounted across a search change: what it said about one filter is not said about the next.
 */
export function usePageAddress() {
  // Optional: a screen rendered on its own has no router state.
  const router: AddressSource = useRouter();
  const subscribe = useCallback(
    (changed: () => void) => router?.subscribe?.('onResolved', changed) ?? (() => undefined),
    [router]
  );
  const read = () => {
    const location = router?.state?.resolvedLocation ?? router?.state?.location;
    return location ? `${location.pathname}${location.searchStr}` : '';
  };
  return useSyncExternalStore(subscribe, read, read);
}
