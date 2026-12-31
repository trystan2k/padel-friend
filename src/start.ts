import { createCsrfMiddleware, createStart } from '@tanstack/react-start';
import { noticeLostRequests } from './lib/keep-page-on-lost-read';
import { observeServerFunctions } from './lib/observe-server-functions';

// Start protects server functions against cross-site requests by itself only while this file does
// not exist. Now that it does, the check has to be listed here.
const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' });

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf],
  functionMiddleware: [observeServerFunctions, noticeLostRequests]
}));
