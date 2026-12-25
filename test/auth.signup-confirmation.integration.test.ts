import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { requireTestEnv } from '../scripts/test-stack-env.mjs';
import { readInviteConfirmation } from '../src/features/auth/invite-confirmation.server';
import { signupRedirectTo } from '../src/features/auth/signup-email';
import { Route } from '../src/routes/auth.callback';
import {
  addPlayer,
  localAdminClient,
  mailFor,
  uniqueEmail
} from './helpers/match-add-player-fixtures';
import { assertLocalSupabaseEnvInCi, localSupabaseEnv } from './helpers/local-supabase-env';
import {
  insertFixtureCommunity,
  insertFixtureEvent,
  signUpFixtureActor
} from './helpers/provisional-player-fixtures';

const environment = localSupabaseEnv();
const ORIGIN = 'http://127.0.0.1:4173';
const NEXT = '/matches/signup-probe?tab=players';

type Handler = (context: { request: Request }) => Promise<Response>;
function isHandlerRecord(value: unknown): value is { GET: Handler; POST: Handler } {
  return typeof value === 'object' && value !== null && 'GET' in value && 'POST' in value;
}

function routeHandlers() {
  const handlers: unknown = Route.options.server?.handlers;
  if (!isHandlerRecord(handlers)) throw new Error('/auth/callback must expose GET and POST');
  return handlers;
}
const handlers = routeHandlers();

/** A device that never signed up: its cookie jar starts empty, so no PKCE verifier. */
function newDevice() {
  const jar = new Map<string, string>();
  const cookie = () => Array.from(jar, ([name, value]) => `${name}=${value}`).join('; ');
  const store = (headers: Headers) => {
    for (const entry of headers.getSetCookie()) {
      const [pair = ''] = entry.split(';');
      const at = pair.indexOf('=');
      const name = pair.slice(0, at);
      const value = pair.slice(at + 1);
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
  };
  return { jar, cookie, store };
}

/** Open the emailed link and press the button, as the confirmation page does. */
async function confirm(link: URL) {
  const device = newDevice();
  const landing = await handlers.GET({ request: new Request(link) });
  device.store(landing.headers);
  const headers = new Headers();
  const confirmation = await readInviteConfirmation(
    new Request(`${ORIGIN}/auth/confirm-invite?kind=signup`, {
      headers: { cookie: device.cookie() }
    }),
    headers
  );
  if (!confirmation || 'error' in confirmation) throw new Error('missing confirmation');
  const pendingCookie = device.cookie();
  const submit = () =>
    handlers.POST({
      request: new Request(`${ORIGIN}/auth/callback`, {
        method: 'POST',
        headers: {
          cookie: pendingCookie,
          origin: ORIGIN,
          'content-type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({ csrf: confirmation.csrf, account: confirmation.account })
      })
    });
  const response = await submit();
  device.store(response.headers);
  return { landing, response, device, replay: submit };
}

/** The sign-up link of the newest mail, entity-decoded the way a mail client opens it. */
async function signupLink(email: string): Promise<URL> {
  const html = await vi.waitFor(async () => {
    const mail = (await mailFor(email)).find((entry) => entry.html.includes('type=signup'));
    if (!mail) throw new Error('no sign-up mail yet');
    return mail.html;
  });
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((match) =>
    match[1]!.replaceAll('&amp;', '&')
  );
  expect(new Set(links).size).toBe(1);
  return new URL(links[0]!);
}

/** `resend` sends the real template even though the test stack auto-confirms sign-ups. */
async function sendSignupMail(email: string) {
  const { url, key } = environment.env!;
  const client = createClient(url, key, {
    auth: { flowType: 'pkce', persistSession: false, autoRefreshToken: false }
  });
  // Auth spaces emails to one address; an invitation sent just before counts too.
  await vi.waitFor(
    async () => {
      const { error } = await client.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: signupRedirectTo(ORIGIN, NEXT) }
      });
      expect(error).toBeNull();
    },
    { timeout: 5_000, interval: 500 }
  );
}

describe('sign-up confirmation link against real Auth', () => {
  const created: string[] = [];

  beforeAll(() => {
    if (!environment.env) return;
    vi.stubEnv('VITE_SUPABASE_URL', environment.env.url);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', environment.env.key);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (!environment.env) return;
    const admin = localAdminClient(environment.env);
    for (const id of created) await admin.auth.admin.deleteUser(id);
  });

  it('requires local Supabase in CI', () => {
    expect(() => assertLocalSupabaseEnvInCi(environment.env, process.env.CI)).not.toThrow();
    expect(requireTestEnv().MAILPIT_URL).toBeTruthy();
  });

  it.skipIf(!environment.env)('signs in on another device and keeps the return path', async () => {
    const admin = localAdminClient(environment.env!);
    const email = uniqueEmail('signup-link');
    const user = await admin.auth.admin.createUser({
      email,
      password: 'Password123!',
      email_confirm: false
    });
    expect(user.error).toBeNull();
    const userId = user.data.user!.id;
    created.push(userId);

    await sendSignupMail(email);
    const link = await signupLink(email);
    expect(link.origin + link.pathname).toBe(`${ORIGIN}/auth/callback`);
    expect(link.searchParams.get('next')).toBe(NEXT);
    const { landing, response, device, replay } = await confirm(link);

    expect(landing.headers.get('location')).toBe(
      `${ORIGIN}/auth/confirm-invite?${new URLSearchParams({ kind: 'signup', next: NEXT })}`
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`${ORIGIN}${NEXT}`);
    expect([...device.jar.keys()].some((name) => /^sb-.*-auth-token/.test(name))).toBe(true);
    const confirmed = await admin.auth.admin.getUserById(userId);
    expect(confirmed.data.user?.email_confirmed_at).toBeTruthy();

    // Clicking the same link again in the same browser returns to the destination without
    // consuming or re-verifying the single-use token.
    const repeat = await handlers.GET({
      request: new Request(link, { headers: { cookie: device.cookie() } })
    });
    expect(repeat.status).toBe(303);
    expect(repeat.headers.get('location')).toBe(`${ORIGIN}${NEXT}`);

    // A used link opened on another device goes through the confirmation step, then fails
    // safely into the expired-link recovery page without granting a session.
    const other = await confirm(link);
    const expiredPage = `${ORIGIN}/auth/confirm-invite?${new URLSearchParams({
      kind: 'signup',
      next: NEXT
    })}`;
    expect(other.landing.headers.get('location')).toBe(expiredPage);
    expect(other.response.status).toBe(303);
    expect(other.response.headers.get('location')).toBe(expiredPage);
    expect([...other.device.jar.keys()].some((name) => /^sb-.*-auth-token/.test(name))).toBe(false);
    expect(other.device.jar.has('pf-invite-confirmation')).toBe(false);

    // A stale form replay still fails safely into the expired-link recovery page.
    const again = await replay();
    expect(again.status).toBe(303);
    expect(again.headers.get('location')).toBe(
      `${ORIGIN}/auth/confirm-invite?${new URLSearchParams({ kind: 'signup', next: NEXT })}`
    );
    expect(again.headers.getSetCookie().join('\n')).not.toMatch(/auth-token=base64-/);
  });

  it.skipIf(!environment.env)('leaves an invited address ready to claim', async () => {
    const env = environment.env!;
    const [adminActor, owner] = await Promise.all([
      signUpFixtureActor(env, 'signup-admin', { displayName: 'Signup Admin', level: 4 }),
      signUpFixtureActor(env, 'signup-owner', { displayName: 'Signup Owner', level: 4 })
    ]);
    const communityId = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    await insertFixtureCommunity({
      id: communityId,
      visibility: 'private',
      adminId: adminActor.id,
      memberIds: [owner.id]
    });
    await insertFixtureEvent({
      id: eventId,
      communityId,
      creatorId: owner.id,
      visibility: 'community_open'
    });
    const email = uniqueEmail('signup-invited');
    const { result } = await addPlayer(env, owner, {
      eventId,
      displayName: 'Invited Ian',
      email,
      level: 3,
      locale: 'en'
    });
    expect(result).toEqual({ status: 'ok' });

    await sendSignupMail(email);
    const { response, device } = await confirm(await signupLink(email));
    expect(response.headers.get('location')).toBe(`${ORIGIN}${NEXT}`);

    const client = createServerClient(env.url, env.key, {
      cookies: {
        getAll: () =>
          parseCookieHeader(device.cookie()).map(({ name, value }) => ({
            name,
            value: value ?? ''
          })),
        setAll: () => {}
      }
    });
    const context = await client.rpc('get_provisional_claim_context');
    expect(context.error).toBeNull();
    expect(JSON.stringify(context.data)).toContain('ready');
  });
});
