import { afterEach, describe, expect, it, vi } from 'vitest';
import { runWithDiagnostics } from '../src/lib/diagnostics.server';
import { noticeLostRequests } from '../src/lib/keep-page-on-lost-read';
import { observeServerFunctions } from '../src/lib/observe-server-functions';
import { startInstance } from '../src/start';

afterEach(() => vi.restoreAllMocks());

type Server = (context: Record<string, unknown>) => unknown;
function serverOf(middleware: { options: object } | undefined): Server {
  const server: unknown = middleware && Reflect.get(middleware.options, 'server');
  if (typeof server !== 'function') throw new Error('middleware has no server step');
  return (context) => Reflect.apply(server, undefined, [context]) as unknown;
}

describe('start instance', () => {
  it('registers the CSRF check and the observing middleware', async () => {
    const options = await startInstance.getOptions();
    expect(options.requestMiddleware).toHaveLength(1);
    expect(options.functionMiddleware).toEqual([observeServerFunctions, noticeLostRequests]);
  });

  async function csrf(site: string, handlerType = 'serverFn') {
    const [middleware] = (await startInstance.getOptions()).requestMiddleware ?? [];
    const passed = new Response('passed');
    const response = await serverOf(middleware)({
      handlerType,
      request: new Request('https://app.example.co/_serverFn/x', {
        method: 'POST',
        headers: { 'Sec-Fetch-Site': site }
      }),
      next: () => passed
    });
    if (!(response instanceof Response)) throw new Error('no response');
    return response === passed ? 200 : response.status;
  }

  it('refuses a cross-site server function request and lets a same-origin one through', async () => {
    await expect(csrf('cross-site')).resolves.toBe(403);
    await expect(csrf('same-origin')).resolves.toBe(200);
  });

  it('leaves page requests from other sites alone', async () => {
    await expect(csrf('cross-site', 'router')).resolves.toBe(200);
  });

  it.each([undefined, null, 'done'])('passes a %s chain result through', async (handled) => {
    const returned = runWithDiagnostics({ kind: 'request', id: 'req-1' }, async () =>
      serverOf(observeServerFunctions)({
        serverFnMeta: { name: 'reviewMatchEventResult' },
        next: async () => handled
      })
    );
    await expect(returned).resolves.toBe(handled);
  });

  it('logs under the server function name and returns the chain result untouched', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const handled = { result: { status: 'error', code: 'unavailable' }, context: {} };
    const returned = await runWithDiagnostics({ kind: 'request', id: 'req-1' }, async () =>
      serverOf(observeServerFunctions)({
        serverFnMeta: { name: 'reviewMatchEventResult' },
        next: async () => handled
      })
    );
    expect(returned).toBe(handled);
    expect(JSON.parse(String(error.mock.calls[0]?.[0]))).toMatchObject({
      operation: 'reviewMatchEventResult',
      code: 'UNAVAILABLE'
    });
  });
});
