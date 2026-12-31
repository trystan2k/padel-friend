import { createRouter } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { routeTree } from './routeTree.gen';
import { RouteErrorScreen } from './components/RouteErrorScreen';
import { keepPageOnLostRead } from './lib/keep-page-on-lost-read';
import { keepScrollOnRefresh } from './lib/keep-scroll-on-refresh';
import { currentNonce } from './lib/security-headers.server';

// The per-request CSP nonce lives in request-scoped storage on the server. Start renders every
// inline script/style through router.options.ssr.nonce; the client reads it back from the
// csp-nonce meta tag the router emits, so nothing is computed in the browser.
const getSsrNonce = createIsomorphicFn()
  .server(() => currentNonce())
  .client(() => undefined);

export function getRouter() {
  const scroll = keepScrollOnRefresh();
  const router = createRouter({
    routeTree,
    scrollRestoration: scroll.scrollRestoration,
    defaultPreload: 'intent',
    defaultErrorComponent: RouteErrorScreen,
    ssr: { nonce: getSsrNonce() }
  });
  scroll.watch(router);
  keepPageOnLostRead(router);
  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
