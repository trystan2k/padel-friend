import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readResultsToReview } from '../src/features/matches/result-review-queue.server';
import { observeOperation, runWithDiagnostics } from '../src/lib/diagnostics.server';
import { observedFetch } from '../src/lib/supabase/observed-fetch.server';

let logged: string[];

beforeEach(() => {
  logged = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const)
    vi.spyOn(console, method).mockImplementation((...args) => void logged.push(args.join(' ')));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubFetch(...answers: (() => Response | Promise<Response>)[]) {
  let call = 0;
  const stub = vi.fn<() => Promise<Response>>(async () => {
    const answer = answers[Math.min(call++, answers.length - 1)];
    if (!answer) throw new Error('no answer');
    return answer();
  });
  vi.stubGlobal('fetch', stub);
  return stub;
}

const json = (body: unknown, status: number) => () =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const offline = () => Promise.reject(new TypeError('fetch failed'));

const client = (fetcher?: typeof fetch) =>
  createClient('https://project.example.co', 'publishable-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(fetcher ? { global: { fetch: fetcher } } : {})
  });

/** Runs a read the way a server function would, answering `unavailable` when it fails. */
function observe<T extends { error: unknown }>(task: () => PromiseLike<T>) {
  return runWithDiagnostics({ kind: 'request', id: 'req-1' }, () =>
    observeOperation('getThing', async () => {
      const answer = await task();
      return { answer, status: answer.error ? 'unavailable' : 'ok' };
    })
  );
}

const lines = () => logged.map((line): unknown => JSON.parse(line));
const rpc = (supabase = client(observedFetch)) => supabase.rpc('review_match', { id: 1 });

describe('observed fetch', () => {
  it.each([
    ['a database error', json({ code: '57014', message: 'canceled' }, 500), '57014'],
    ['a lock timeout', json({ code: '55P03', message: 'locked' }, 500), '55P03'],
    ['a full pool', json({ code: 'PGRST003', message: 'timed out' }, 504), 'PGRST003'],
    [
      'a gateway page',
      () => new Response('<html>Gateway timeout</html>', { status: 504 }),
      'HTTP_504'
    ],
    ['a network error', offline, 'NETWORK_ERROR']
  ])('records %s', async (_name, answer, failure) => {
    stubFetch(answer);
    await observe(() => rpc());
    expect(lines()).toMatchObject([
      { operation: 'getThing', failure, source: 'review_match', attempt: 1 }
    ]);
  });

  it.each([
    ['PGRST202', 404],
    ['42501', 403]
  ])('keeps %s when a wrapper error is swallowed', async (code, status) => {
    stubFetch(json({ code, message: 'refused' }, status));
    await observe(async () => {
      const answer = await readResultsToReview(client(observedFetch), 'user', null);
      return { error: answer.status === 'unavailable' };
    });
    expect(lines()).toMatchObject([{ failure: code, source: 'list_match_events' }]);
  });

  it('calls an answer it cannot read unreadable', async () => {
    stubFetch(() => new Response('<html>', { status: 200 }));
    await observe(() => rpc());
    expect(lines()).toMatchObject([{ failure: 'UNREADABLE_RESPONSE' }]);
  });

  it.each([
    ['a database error', json({ code: '57014', message: 'canceled', details: 'd' }, 500)],
    ['a result', json([{ id: 1 }], 200)]
  ])('gives the caller %s unchanged', async (_name, answer) => {
    stubFetch(answer);
    const plain = await rpc(client());
    const { answer: observed } = await observe(() => rpc());
    expect(observed).toEqual(plain);
  });

  it('forgets a read that recovered on retry', async () => {
    vi.useFakeTimers();
    const stub = stubFetch(offline, offline, json([], 200));
    const pending = observe(() => client(observedFetch).from('matches').select('id'));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(pending).resolves.toMatchObject({ status: 'ok' });
    expect(stub).toHaveBeenCalledTimes(3);
    expect(logged).toEqual([]);
  });

  it('writes one line with the attempt count for a read that keeps failing', async () => {
    vi.useFakeTimers();
    const stub = stubFetch(offline);
    const pending = observe(() => client(observedFetch).from('matches').select('id'));
    await vi.advanceTimersByTimeAsync(10_000);
    await pending;
    expect(stub).toHaveBeenCalledTimes(4);
    expect(lines()).toMatchObject([{ failure: 'NETWORK_ERROR', source: 'matches', attempt: 4 }]);
    expect(logged).toHaveLength(1);
  });

  it('never logs a message, detail, hint, SQL, e-mail or token', async () => {
    const sql = 'select secret from players';
    const email = 'player@example.com';
    // Built at runtime, so that secret scanners find no token literal in this file.
    const jwt = [{ alg: 'HS256' }, { sub: '1' }, 'signature']
      .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
      .join('.');
    const sensitive = `${sql} ${email} ${jwt}`;
    stubFetch(json({ code: sensitive, message: sensitive, details: email, hint: jwt }, 500));
    await observe(() => rpc());
    expect(lines()).toMatchObject([{ failure: 'HTTP_500' }]);
    for (const part of [sql, 'secret', email, jwt, 'eyJ'])
      expect(logged.join('\n')).not.toContain(part);
  });

  it('only passes through outside an operation', async () => {
    const response = new Response('{}', { status: 500 });
    const clone = vi.spyOn(response, 'clone');
    stubFetch(() => response);
    await expect(observedFetch('https://project.example.co/rest/v1/matches')).resolves.toBe(
      response
    );
    expect(clone).not.toHaveBeenCalled();
  });

  it('is used by every server-side Supabase client', () => {
    const source = path.resolve(__dirname, '../src');
    // The browser client, and the callback route, which answers with a redirect.
    const exempt = ['lib/supabase/client.ts', 'routes/auth.callback.ts'];
    const without = readdirSync(source, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file) && !exempt.includes(file))
      .filter((file) => {
        const text = readFileSync(path.join(source, file), 'utf8');
        const clients = text.match(/create(?:Server)?Client</g)?.length ?? 0;
        return clients > (text.match(/fetch: observedFetch/g)?.length ?? 0);
      });
    expect(without).toEqual([]);
  });
});
