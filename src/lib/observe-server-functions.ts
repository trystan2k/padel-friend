import { createMiddleware } from '@tanstack/react-start';
import { observeOperation } from './diagnostics.server';

/**
 * Runs around every server function (registered in src/start.ts), so that each fallback answer is
 * logged with its cause. The compiler removes the `.server()` body from the browser bundle.
 */
export const observeServerFunctions = createMiddleware({ type: 'function' }).server(
  ({ next, serverFnMeta }) =>
    observeOperation(
      serverFnMeta.name,
      async () => next(),
      // Reading the answer must never turn it into an error.
      (handled: unknown) =>
        handled && typeof handled === 'object' ? Reflect.get(handled, 'result') : undefined
    )
);
