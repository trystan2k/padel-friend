import { useRouter, useRouterState, type AnyRoute, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useSyncExternalStore } from 'react';
import { refreshRoute } from '../lib/refresh-route';

type Attempt = { href: string; state: 'running' | 'failed' };

function createRetry(router: AnyRouter) {
  let attempt: Attempt | null = null;
  let screens = 0;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const set = (next: Attempt | null) => {
    attempt = next;
    notify();
  };
  const read = () => (attempt?.href === router.state.location.href ? attempt.state : null);
  return {
    read,
    shown: () => screens > 0,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Counts the screens, to forget the outcome once the last one is gone for good. */
    mount: () => {
      screens += 1;
      notify();
      return () => {
        screens -= 1;
        notify();
        // A replaced screen mounts again in the same commit.
        queueMicrotask(() => {
          if (screens === 0) attempt = null;
        });
      };
    },
    start: () => {
      if (read() === 'running') return;
      const own: Attempt = { href: router.state.location.href, state: 'running' };
      set(own);
      const fail = () => attempt === own && set({ ...own, state: 'failed' });
      void refreshRoute(router).then(
        // A read that succeeds can still leave a screen, as with a component that throws: a turn
        // later the read has rendered, and a screen that is still there has failed.
        () =>
          setTimeout(() => {
            if (screens > 0) fail();
          }),
        fail
      );
    }
  };
}

const retries = new WeakMap<AnyRouter, ReturnType<typeof createRetry>>();

function retryOf(router: AnyRouter) {
  const retry = retries.get(router) ?? createRetry(router);
  retries.set(router, retry);
  return retry;
}

/**
 * Whether the router's own error screen is on the page, for the chrome around it. A failed load is
 * known from the router, also in the server's render; a component that throws only once the screen
 * has mounted.
 */
export function useErrorScreenShown() {
  const router = useRouter();
  const failed = useRouterState({
    select: (state) => {
      const match = state.matches.find(({ status }) => status === 'error');
      if (!match) return false;
      // Read by id: a test's route tree is not the app's registered one.
      const route: AnyRoute | undefined = Reflect.get(router.routesById, match.routeId);
      return !route?.options.errorComponent;
    }
  });
  const retry = retryOf(router);
  const mounted = useSyncExternalStore(retry.subscribe, retry.shown, () => false);
  return failed || mounted;
}

/**
 * The retry of an error screen. It lives outside the screen because the router replaces the screen
 * whenever its match changes, also while the retry is still reading. It is the route's tracked
 * read, so that its outcome flags the page's readers fresh or stale.
 */
export function useRouteRetry() {
  const router = useRouter();
  const retry = retryOf(router);
  const attempt = useSyncExternalStore(retry.subscribe, retry.read, () => null);
  useEffect(() => retry.mount(), [retry]);
  return { attempt, start: retry.start };
}
