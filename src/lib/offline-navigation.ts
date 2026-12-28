import { isTransportFailure } from './connectivity';

// Route guards read the server on every navigation, a search change too. Without a connection that
// read gets no response, which says nothing about the session: a client navigation then keeps what
// the server already answered for the mounted view. Every other failure, and every answer, stands.
// Server functions and RLS still authorize each read and write.

type SessionAnswer = { authenticated: boolean; userId: string | null; complete: boolean };

/** What the server last said about the session of the mounted private view. */
let answer: SessionAnswer | null = null;

/**
 * A private view is mounted only after the server answered "signed in and complete", also on a
 * first load, where the browser never asked. Call it from an effect, which never runs on the
 * server, and call the returned function when the view goes away.
 */
export function confirmIdentity(userId: string): () => void {
  answer = { authenticated: true, userId, complete: true };
  return () => {
    answer = null;
  };
}

/**
 * A later answer replaces it, also one that did not navigate, such as for a link preload. Without a
 * mounted view nothing is kept, so the server never holds one request's session for another.
 */
export function rememberAnswer<T extends SessionAnswer>(next: T): T {
  const { authenticated, userId, complete } = next;
  if (answer) answer = { authenticated, userId, complete };
  return next;
}

export const lastAnswer = () => answer;

/** `fallback` stands in only when the request got no response; a `null` fallback rethrows. */
export async function orWithoutResponse<T, F = T>(
  read: () => Promise<T>,
  fallback: () => F | null
): Promise<T | F> {
  try {
    return await read();
  } catch (error) {
    const value = isTransportFailure(error) ? fallback() : null;
    if (value === null) throw error;
    return value;
  }
}
