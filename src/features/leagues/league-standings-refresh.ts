import { useEffect } from 'react';
import { usePageAddress } from '../../lib/use-page-address';
import { useAuthoritativeRefresh } from '../../lib/use-authoritative-refresh';

/** Longest delay `setTimeout` accepts; a farther cutoff is reached in several timers. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

/**
 * Re-reads when the page is returned to, and once at `cutoffAt` so a Fixed League's close is picked
 * up without user action. Never overlaps itself and stops as soon as it is disabled or unmounted.
 */
export function useRefreshWhenVisible(
  refresh: () => Promise<unknown>,
  enabled: boolean,
  cutoffAt: string | null = null,
  scope = 'league'
) {
  const address = usePageAddress();
  const { refreshNow } = useAuthoritativeRefresh({
    scope: `${scope}@${address}`,
    enabled,
    route: true,
    refresh
  });
  useEffect(() => {
    if (!enabled) return undefined;
    const cutoff = cutoffAt ? Date.parse(cutoffAt) : Number.NaN;
    // An already-passed cutoff needs no timer: the page was read after it.
    if (!(cutoff > Date.now())) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      const delay = cutoff - Date.now();
      timer =
        delay > MAX_TIMER_DELAY_MS
          ? setTimeout(arm, MAX_TIMER_DELAY_MS)
          : setTimeout(refreshNow, delay);
    };
    arm();
    return () => clearTimeout(timer);
  }, [enabled, cutoffAt, refreshNow]);
}
