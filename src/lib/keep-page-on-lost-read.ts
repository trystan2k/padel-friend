import type { AnyRoute, AnyRouter } from '@tanstack/react-router';
import { createMiddleware } from '@tanstack/react-start';
import { isTransportFailure } from './connectivity';

type Reread = { lost: boolean };

/** The re-read under way on each router. */
const rereads = new Map<object, Reread>();

/** A request got no response: every re-read under way is missing something. */
export function noteLostRequest() {
  for (const reread of rereads.values()) reread.lost = true;
}

/**
 * Registered in src/start.ts. Loaders turn a failed read into an empty or error result, so only
 * the request itself can tell that there was no response.
 */
export const noticeLostRequests = createMiddleware({ type: 'function' }).client(
  async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      if (isTransportFailure(error)) noteLostRequest();
      throw error;
    }
  }
);

/** Marks a re-read of `router`; the returned call ends it and tells whether a request was lost. */
export function trackReread(router: object) {
  const reread = { lost: false };
  rereads.set(router, reread);
  return () => {
    if (rereads.get(router) === reread) rereads.delete(router);
    return reread.lost;
  };
}

type Loader = (context: { cause: string }) => unknown;
const isLoader = (value: unknown): value is Loader => typeof value === 'function';

/**
 * A re-read that gets no response keeps the page as it was, instead of replacing its content (and
 * anything typed in it) with an error. Only then: a first read, a navigation and an answer from
 * the server, a refusal included, behave as before. Browser only: routes are shared between server
 * requests.
 */
export function keepPageOnLostRead(router: Pick<AnyRouter, 'routesById' | 'state'>) {
  if (typeof document === 'undefined') return;
  const routes: AnyRoute[] = Object.values(router.routesById);
  for (const route of routes) {
    const load: unknown = route.options.loader;
    if (!isLoader(load)) continue;
    route.options.loader = async (context: { cause: string }) => {
      const shown = () => {
        if (!rereads.get(router)?.lost || context.cause !== 'stay') return undefined;
        return router.state.matches.find((match) => match.routeId === route.id)?.loaderData;
      };
      let data: unknown;
      try {
        data = await load(context);
      } catch (error) {
        if (isTransportFailure(error)) noteLostRequest();
        const kept: unknown = shown();
        if (kept === undefined) throw error;
        return kept;
      }
      return shown() ?? data;
    };
  }
}
