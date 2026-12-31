import { useEffect } from 'react';
import { usePullStatus } from '../../components/RefreshStatusProvider';
import { rereadMounted, type RereadOutcome } from '../../lib/authoritative-refresh';
import { isOffline } from '../../lib/connectivity';
import { ROUTE_READ_DEADLINE_MS } from '../../lib/refresh-route';
import { detectPwaCapabilities } from '../pwa/install-state';
import { watchPullGesture } from './pull-gesture';

/**
 * Pull to refresh for the installed app only: a browser tab keeps its own gesture. It draws
 * nothing; the indicator sits under the page header (see RefreshStatusProvider).
 */
export function PullToRefresh() {
  const { setPull, setOffline } = usePullStatus();
  useEffect(() => {
    if (!setPull || !detectPwaCapabilities().standalone) return undefined;
    const root = document.documentElement;
    const overscroll = root.style.overscrollBehaviorY;
    // Android's installed app has a pull gesture of its own, which would reload the whole page.
    root.style.overscrollBehaviorY = 'contain';
    let busy = false;
    let mounted = true;
    const refresh = async () => {
      if (isOffline()) {
        setPull(null);
        setOffline(true);
        return;
      }
      busy = true;
      setPull('refreshing');
      let timer: ReturnType<typeof setTimeout> | undefined;
      // A read that never answers must not leave the indicator spinning.
      const outcome = await Promise.race([
        rereadMounted(),
        new Promise<RereadOutcome>((resolve) => {
          timer = setTimeout(() => resolve('failed'), ROUTE_READ_DEADLINE_MS);
        })
      ]);
      clearTimeout(timer);
      busy = false;
      // Success is only said for a page that was read; a failure shows as the stale notice.
      if (mounted) setPull(outcome === 'read' ? 'done' : outcome === 'skipped' ? 'held' : null);
    };
    const online = () => setOffline(false);
    window.addEventListener('online', online);
    const stop = watchPullGesture({
      onPull: setPull,
      onRefresh: () => void refresh(),
      isBusy: () => busy
    });
    return () => {
      mounted = false;
      stop();
      window.removeEventListener('online', online);
      root.style.overscrollBehaviorY = overscroll;
      setPull(null);
    };
  }, [setPull, setOffline]);
  return null;
}
