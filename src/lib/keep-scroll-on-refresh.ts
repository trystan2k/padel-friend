import type { AnyRouter } from '@tanstack/react-router';

/**
 * The router moves the scroll after every load, also after `router.invalidate()`, back to where it
 * was when the load started (TanStack/router#9416). A reader who scrolled or tabbed meanwhile
 * would be thrown back. This turns that off while the loaded entry is the one already on screen.
 */
export function keepScrollOnRefresh() {
  let refreshing = false;
  return {
    /** The router's `scrollRestoration` option. */
    scrollRestoration: () => !refreshing,
    watch(router: Pick<AnyRouter, 'subscribe'>) {
      router.subscribe('onBeforeLoad', ({ hrefChanged, fromLocation, toLocation }) => {
        // The history entry's id, the router's own default scroll key.
        // oxlint-disable-next-line no-underscore-dangle
        refreshing = !hrefChanged && fromLocation?.state.__TSR_key === toLocation.state.__TSR_key;
      });
      // The router has just forgotten what was scrolled, and no scroll of its own follows to
      // record it again: without this, going back could miss what was scrolled during the refresh.
      router.subscribe('onRendered', () => {
        if (refreshing) document.dispatchEvent(new Event('scroll'));
      });
    }
  };
}
