import { isTransportFailure } from './connectivity';
import { isReadFailure } from './read-failures';
import { getBrowserClient } from './supabase/client';

// Route guards read the server on every navigation and re-read. A read that fails (no connection, or
// a server error that is not a refusal) says nothing about the session: the guard then keeps what the
// server already answered for the mounted view. Every answer, a refusal included, stands.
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

/** The answer that may stand in for the session read that failed with `error`, if any. */
export async function answerFor(error: unknown) {
  // Offline there is no other account to protect against, and a "signed out" answer only redirects.
  if (isTransportFailure(error) || !answer?.authenticated) return answer;
  // The server answers again: another tab may have signed out or switched account since.
  const { data } = await getBrowserClient().auth.getSession();
  // The answer may have changed while waiting: a "signed out" one only redirects.
  if (!answer?.authenticated) return answer;
  return answer.userId === data.session?.user.id ? answer : null;
}

/** `fallback` stands in only when the read failed; a `null` fallback rethrows. */
export async function orFailedRead<T, F = T>(
  read: () => Promise<T>,
  fallback: (error: unknown) => F | null | Promise<F | null>
): Promise<T | F> {
  try {
    return await read();
  } catch (error) {
    const value = isReadFailure(error) ? await fallback(error) : null;
    if (value === null) throw error;
    return value;
  }
}
