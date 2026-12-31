import { clearFailure, isObservingOperation, recordFailure } from '../diagnostics.server';

// The `fetch` of every Supabase client used by server functions. It keeps the code of a failed call
// for the fallback log line, before any model mapper drops it. Only a pattern-checked code and the
// RPC or table name are kept: never a message, details, hint or body.

/** SQLSTATE or PostgREST code. */
const FAILURE_CODE = /^(?:[A-Z0-9]{5}|PGRST[A-Z0-9]{1,3})$/;

/** RPC or table name. Other paths are left out: Storage paths hold user IDs. */
function sourceOf(url: string) {
  return /\/rest\/v1\/(?:rpc\/)?([^/?]+)/.exec(url)?.[1];
}

async function failureOf(response: Response) {
  try {
    const body: unknown = await response.clone().json();
    const code: unknown = body && typeof body === 'object' ? Reflect.get(body, 'code') : undefined;
    if (typeof code === 'string' && FAILURE_CODE.test(code)) return code;
  } catch {
    // A gateway page or an empty body: the status is all there is.
  }
  return `HTTP_${response.status}`;
}

export const observedFetch: typeof fetch = async (input, init) => {
  if (!isObservingOperation()) return fetch(input, init);
  const url = input instanceof Request ? input.url : String(input);
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  // Identifies "the same call" across retries. Held in request memory only, never logged.
  const key = `${method} ${url} ${typeof init?.body === 'string' ? init.body : ''}`;
  const source = sourceOf(url);
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    recordFailure(key, { failure: 'NETWORK_ERROR', source, severe: true });
    // guard-allow: raw-throw supabase-js must see the rejection exactly as fetch raised it
    throw error;
  }
  if (response.ok) clearFailure(key);
  else
    recordFailure(key, {
      failure: await failureOf(response),
      source,
      severe: response.status >= 500
    });
  return response;
};
