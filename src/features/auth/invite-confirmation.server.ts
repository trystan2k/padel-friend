import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { authCookieOptions } from '../../lib/supabase/cookie-options';
import type { Database } from '../../lib/supabase/database.types';
import { observedFetch } from '../../lib/supabase/observed-fetch.server';
import { isRetryableFailure } from './auth-errors';
import { normalizeReturnPath, optionalReturnPath } from './return-path';
import { EMAIL_LINK_LIFETIME_HOURS } from './signup-email';

function cookieName(request: Request) {
  return new URL(request.url).protocol === 'https:'
    ? '__Host-pf-invite-confirmation'
    : 'pf-invite-confirmation';
}
function signupMarkerName(request: Request) {
  return new URL(request.url).protocol === 'https:'
    ? '__Host-pf-signup-confirmed'
    : 'pf-signup-confirmed';
}
const MAX_AGE = 10 * 60;
const SIGNUP_MARKER_MAX_AGE = EMAIL_LINK_LIFETIME_HOURS * 60 * 60;

type SignupMarker = { tokenDigest: string; account: string; expires: number };

/** Which emailed link is waiting for confirmation: an invitation or a sign-up. */
export type ConfirmationType = 'invite' | 'signup';

type PendingInvite = {
  type: ConfirmationType;
  tokenHash: string;
  next: string;
  expires: number;
  secret: string;
};

export function privateInviteHeaders() {
  return new Headers({
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer'
  });
}

function cookieOptions(url: URL) {
  return {
    ...authCookieOptions(url.protocol),
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: MAX_AGE
  };
}

function pendingInvite(request: Request): PendingInvite | null {
  const value = parseCookieHeader(request.headers.get('cookie') ?? '').find(
    (cookie) => cookie.name === cookieName(request)
  )?.value;
  if (!value) return null;
  try {
    const pending: unknown = JSON.parse(value);
    if (
      typeof pending !== 'object' ||
      pending === null ||
      ('type' in pending && pending.type !== 'invite' && pending.type !== 'signup') ||
      !('tokenHash' in pending) ||
      typeof pending.tokenHash !== 'string' ||
      !pending.tokenHash ||
      pending.tokenHash.length > 1024 ||
      !('next' in pending) ||
      typeof pending.next !== 'string' ||
      !('expires' in pending) ||
      typeof pending.expires !== 'number' ||
      pending.expires <= Date.now() ||
      pending.expires > Date.now() + MAX_AGE * 1000 ||
      !('secret' in pending) ||
      typeof pending.secret !== 'string' ||
      !/^[a-f0-9]{64}$/.test(pending.secret)
    )
      return null;
    return {
      // Cookies staged before this field existed are invitations.
      type: 'type' in pending && pending.type === 'signup' ? 'signup' : 'invite',
      tokenHash: pending.tokenHash,
      next: normalizeReturnPath(pending.next),
      expires: pending.expires,
      secret: pending.secret
    };
  } catch {
    return null;
  }
}

// A sign-up page also gets the return path, for its links once the cookie can no longer be used.
// It is a navigation hint only: verification takes `next` from the signed cookie.
function confirmationPage(type: ConfirmationType, next: unknown, retry = false) {
  if (type !== 'signup') return '/auth/confirm-invite';
  const search = new URLSearchParams({
    kind: 'signup',
    ...optionalReturnPath(next),
    ...(retry ? { retry: '1' } : {})
  });
  return `/auth/confirm-invite?${search.toString()}`;
}

async function digestToken(tokenHash: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tokenHash));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function signupMarker(request: Request): SignupMarker | null {
  const value = parseCookieHeader(request.headers.get('cookie') ?? '').find(
    (cookie) => cookie.name === signupMarkerName(request)
  )?.value;
  if (!value) return null;
  try {
    const marker: unknown = JSON.parse(value);
    if (
      typeof marker !== 'object' ||
      marker === null ||
      !('tokenDigest' in marker) ||
      typeof marker.tokenDigest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(marker.tokenDigest) ||
      !('account' in marker) ||
      typeof marker.account !== 'string' ||
      !marker.account ||
      marker.account.length > 128 ||
      !('expires' in marker) ||
      typeof marker.expires !== 'number' ||
      marker.expires <= Date.now() ||
      marker.expires > Date.now() + SIGNUP_MARKER_MAX_AGE * 1000
    )
      return null;
    return { tokenDigest: marker.tokenDigest, account: marker.account, expires: marker.expires };
  } catch {
    return null;
  }
}

function appendSignupMarker(
  headers: Headers,
  request: Request,
  tokenDigest: string,
  account: string
) {
  const url = new URL(request.url);
  const marker: SignupMarker = {
    tokenDigest,
    account,
    expires: Date.now() + SIGNUP_MARKER_MAX_AGE * 1000
  };
  headers.append(
    'Set-Cookie',
    serializeCookieHeader(signupMarkerName(request), JSON.stringify(marker), {
      ...authCookieOptions(url.protocol),
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SIGNUP_MARKER_MAX_AGE
    })
  );
}

export async function stageInvite(
  request: Request,
  tokenHash: string,
  next: string,
  type: ConfirmationType
) {
  const url = new URL(request.url);
  const headers = privateInviteHeaders();
  const returnPath = normalizeReturnPath(next);
  if (type === 'signup') {
    // The marker is an unsigned client cookie and only a navigation hint: replay still requires
    // `getClaims()` to confirm the current account and can never authorize a session.
    const marker = signupMarker(request);
    let tokenDigest: string | null = null;
    try {
      tokenDigest = await digestToken(tokenHash);
    } catch {
      // The replay marker is a convenience; a digest failure falls through to normal staging.
    }
    if (marker && tokenDigest && marker.tokenDigest === tokenDigest) {
      const session = inviteSession(request);
      let identity: Awaited<ReturnType<typeof currentAccount>>;
      try {
        identity = await currentAccount(session);
      } finally {
        session.flush(headers);
      }
      if (identity?.account === marker.account) {
        headers.set('Location', new URL(returnPath, url).toString());
        return new Response(null, { status: 303, headers });
      }
    }
  }
  const pending: PendingInvite = {
    type,
    tokenHash,
    next: returnPath,
    expires: Date.now() + MAX_AGE * 1000,
    secret: Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('')
  };
  headers.append(
    'Set-Cookie',
    serializeCookieHeader(cookieName(request), JSON.stringify(pending), cookieOptions(url))
  );
  // Do not propagate the bearer token to rendered URLs, assets or navigation.
  headers.set('Location', new URL(confirmationPage(type, pending.next), url).toString());
  return new Response(null, { status: 303, headers });
}

type CookieWrite = { value: string; options: Parameters<typeof serializeCookieHeader>[2] };

// One request-scoped cookie state shared by every Auth call of a request: writes (rotated refresh
// token, re-chunked or cleared session fragments) feed back into later reads, and only the final
// write per cookie name reaches the response, so no stale chunk or spent token is left behind.
function inviteSession(request: Request) {
  const jar = new Map(
    parseCookieHeader(request.headers.get('cookie') ?? '').flatMap((cookie) =>
      cookie.value === undefined ? [] : [[cookie.name, cookie.value] as const]
    )
  );
  const writes = new Map<string, CookieWrite>();
  const client = createServerClient<Database>(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    {
      cookieOptions: authCookieOptions(new URL(request.url).protocol),
      global: { fetch: observedFetch },
      cookies: {
        getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
        setAll(cookies) {
          for (const { name, value, options } of cookies) {
            if (value === '') jar.delete(name);
            else jar.set(name, value);
            writes.set(name, { value, options });
          }
        }
      }
    }
  );
  return {
    client,
    flush(headers: Headers) {
      for (const [name, { value, options }] of writes) {
        headers.append('Set-Cookie', serializeCookieHeader(name, value, options));
      }
      writes.clear();
    }
  };
}

type InviteSession = ReturnType<typeof inviteSession>;

// getClaims may rotate the refresh token, so its cookie updates must reach the browser. A failed
// check is "unknown", never "no account": callers fail closed instead of replacing the session.
async function currentAccount(session: InviteSession) {
  try {
    const { data, error } = await session.client.auth.getClaims();
    if (error) return null;
    const claims = data?.claims;
    return {
      account: typeof claims?.sub === 'string' ? claims.sub : '',
      email: typeof claims?.email === 'string' ? claims.email : null
    };
  } catch {
    return null;
  }
}

function message(pending: PendingInvite, account: string) {
  return new TextEncoder().encode(
    JSON.stringify([pending.type, pending.tokenHash, pending.next, pending.expires, account])
  );
}

function signingKey(secret: string) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function readInviteConfirmation(request: Request, headers = new Headers()) {
  const pending = pendingInvite(request);
  if (!pending) return null;
  const session = inviteSession(request);
  let identity: Awaited<ReturnType<typeof currentAccount>>;
  try {
    identity = await currentAccount(session);
  } finally {
    session.flush(headers);
  }
  if (!identity) return { error: 'verification_failed' as const };
  const signature = await crypto.subtle.sign(
    'HMAC',
    await signingKey(pending.secret),
    message(pending, identity.account)
  );
  return {
    ...identity,
    csrf: Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join(
      ''
    )
  };
}

export async function confirmInvite(request: Request) {
  const url = new URL(request.url);
  const headers = privateInviteHeaders();
  const forbidden = () => new Response(null, { status: 403, headers });
  const fetchSite = request.headers.get('sec-fetch-site');
  if (
    request.headers.get('origin') !== url.origin ||
    (fetchSite !== null && fetchSite !== 'same-origin') ||
    request.headers.get('content-type')?.split(';')[0]?.trim() !==
      'application/x-www-form-urlencoded'
  )
    return forbidden();

  const pending = pendingInvite(request);
  const form = new URLSearchParams(await request.text());
  // The link expired or was already used since the page loaded: show its expired state. The
  // cookie that named the link is gone, so the posted kind and next only shape that page.
  if (!pending) {
    const page = confirmationPage(
      form.get('kind') === 'signup' ? 'signup' : 'invite',
      form.get('next')
    );
    headers.set('Location', new URL(page, url).toString());
    return new Response(null, { status: 303, headers });
  }
  const csrf = form.get('csrf') ?? '';
  const account = form.get('account') ?? '';
  if (!/^[a-f0-9]{64}$/.test(csrf)) return forbidden();
  const signature = Uint8Array.from(csrf.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
  if (
    !(await crypto.subtle.verify(
      'HMAC',
      await signingKey(pending.secret),
      signature,
      message(pending, account)
    ))
  )
    return forbidden();
  // A stale tab must not switch an account different from the warning shown. An unverifiable
  // current session never proceeds to verifyOtp. Every Auth call below may rotate cookies, so the
  // single flush sits in `finally`: it runs on every return and on any throw, before the response
  // is built, and a thrown Auth call fails closed like a failed one.
  const session = inviteSession(request);
  const login = (next?: string) => {
    const destination = new URL('/login?authError=1', url);
    if (next && next !== '/dashboard') destination.searchParams.set('next', next);
    return destination;
  };
  const clearPending = () =>
    headers.append(
      'Set-Cookie',
      serializeCookieHeader(cookieName(request), '', {
        ...cookieOptions(url),
        maxAge: 0
      })
    );
  let status = 303;
  let destination: URL | undefined;
  try {
    const current = await currentAccount(session);
    // An unchecked session spends nothing: a sign-up keeps its link and next, and the page says
    // the link could not be verified.
    if (!current)
      destination =
        pending.type === 'signup'
          ? new URL(confirmationPage(pending.type, pending.next), url)
          : login();
    else if (current.account !== account) status = 403;
    else {
      let verifyError: unknown;
      let confirmedAccount: string | undefined;
      try {
        const { data, error } = await session.client.auth.verifyOtp({
          token_hash: pending.tokenHash,
          type: pending.type
        });
        verifyError = error;
        confirmedAccount = data?.user?.id ?? data?.session?.user?.id ?? undefined;
      } catch (error) {
        verifyError = error;
      }
      if (!verifyError) {
        clearPending();
        destination = new URL(normalizeReturnPath(pending.next), url);
        if (pending.type === 'signup' && confirmedAccount) {
          let tokenDigest: string | null = null;
          try {
            tokenDigest = await digestToken(pending.tokenHash);
          } catch {
            // The replay marker is a convenience; a confirmed session must still redirect.
          }
          if (tokenDigest) appendSignupMarker(headers, request, tokenDigest, confirmedAccount);
        }
      } else if (pending.type === 'signup' && isRetryableFailure(verifyError)) {
        destination = new URL(confirmationPage('signup', pending.next, true), url);
      } else if (pending.type === 'signup') {
        clearPending();
        destination = new URL(confirmationPage('signup', pending.next), url);
      } else {
        clearPending();
        destination = login(pending.next);
      }
    }
  } catch {
    if (pending.type === 'signup') {
      clearPending();
      destination = new URL(confirmationPage('signup', pending.next), url);
    } else {
      clearPending();
      destination = login(pending.next);
    }
  } finally {
    session.flush(headers);
  }
  if (destination) headers.set('Location', destination.toString());
  return new Response(null, { status, headers });
}
