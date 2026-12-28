import { isTransportFailure } from './connectivity';

// Route guards read the server on every navigation, a search change too. Without a connection that
// read gets no response, which says nothing about the session: a client navigation then keeps what
// the server already answered for the mounted view. Every other failure, and every answer, stands.
// Server functions and RLS still authorize each read and write.

let confirmed: string | null = null;

/**
 * Remembers the identity of the mounted private view. Call it from an effect, which never runs on
 * the server, and call the returned function when the view goes away.
 */
export function confirmIdentity(userId: string): () => void {
  confirmed = userId;
  return () => {
    confirmed = null;
  };
}

export const confirmedIdentity = () => confirmed;

/** `fallback` stands in only when the request got no response; a `null` fallback rethrows. */
export async function orWithoutResponse<T>(
  read: () => Promise<T>,
  fallback: () => T | null
): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const value = isTransportFailure(error) ? fallback() : null;
    if (value === null) throw error;
    return value;
  }
}
