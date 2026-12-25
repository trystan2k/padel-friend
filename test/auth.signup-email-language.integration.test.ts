// @vitest-environment jsdom
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { signupRedirectTo } from '../src/features/auth/signup-email';
import { localAdminClient } from './helpers/match-add-player-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { requireTestEnv } from '../scripts/test-stack-env.mjs';

const COPY = {
  en: { subject: 'Confirm your email', heading: 'Confirm your email', cta: 'Confirm email' },
  es: { subject: 'Confirma tu correo', heading: 'Confirma tu correo', cta: 'Confirmar correo' },
  'pt-BR': {
    subject: 'Confirme seu e-mail',
    heading: 'Confirme seu e-mail',
    cta: 'Confirmar e-mail'
  }
} as const;

type Mail = { ID: string; Subject: string; HTML: string };

const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object') throw new Error('Invalid Mailpit response');
  return Object.fromEntries(Object.entries(value));
};

/** Waits for `count` messages to the address and returns them all, newest first. */
async function mails(email: string, count: number): Promise<Mail[]> {
  const mailpit = requireTestEnv().MAILPIT_URL;
  const get = async (path: string) => record(await (await fetch(`${mailpit}${path}`)).json());
  let ids: string[] = [];
  await vi.waitFor(
    async () => {
      const found = await get(`/api/v1/search?query=${encodeURIComponent('to:' + email)}`);
      ids = Array.isArray(found.messages)
        ? found.messages.map((message) => String(record(message).ID))
        : [];
      expect(ids).toHaveLength(count);
    },
    { timeout: 10_000 }
  );
  return Promise.all(
    ids.map(async (ID) => {
      const mail = await get(`/api/v1/message/${ID}`);
      return { ID, Subject: String(mail.Subject), HTML: String(mail.HTML) };
    })
  );
}

// The test stack autoconfirms sign-ups, so each case creates an unconfirmed user holding the
// metadata and asks real Auth to send (and resend) its confirmation email.
describe('sign-up confirmation email language, through real Auth', () => {
  it.each([
    { label: 'en', metadata: { padel_lang: 'en' }, lang: 'en' },
    { label: 'es', metadata: { padel_lang: 'es' }, lang: 'es' },
    { label: 'pt-BR', metadata: { padel_lang: 'pt-BR' }, lang: 'pt-BR' },
    { label: 'no metadata', metadata: {}, lang: 'en' },
    { label: 'unknown', metadata: { padel_lang: '<b>fr</b>' }, lang: 'en' },
    { label: 'number', metadata: { padel_lang: 5 }, lang: 'en' },
    { label: 'list', metadata: { padel_lang: ['es'] }, lang: 'en' },
    { label: 'object', metadata: { padel_lang: { es: true } }, lang: 'en' },
    { label: 'null', metadata: { padel_lang: null }, lang: 'en' },
    // An invited player's account carries only the invitation metadata.
    { label: 'invited es', metadata: { padel_invite_lang: 'es' }, lang: 'es' },
    { label: 'invited pt-BR', metadata: { padel_invite_lang: 'pt-BR' }, lang: 'pt-BR' },
    { label: 'own wins', metadata: { padel_lang: 'en', padel_invite_lang: 'es' }, lang: 'en' },
    { label: 'own unknown', metadata: { padel_lang: 'fr', padel_invite_lang: 'es' }, lang: 'es' },
    { label: 'invite number', metadata: { padel_invite_lang: 5 }, lang: 'en' }
  ] as const)('writes subject and body in one language: $label', async ({ metadata, lang }) => {
    const { env, reason } = localSupabaseEnv();
    if (!env) throw new Error(reason);
    const admin = localAdminClient(env);
    const anon = createClient(env.url, env.key, { auth: { persistSession: false } });
    const email = `signup-language-${crypto.randomUUID()}@example.test`;
    const created = await admin.auth.admin.createUser({
      email,
      password: 'Password123!',
      email_confirm: false,
      user_metadata: metadata
    });
    expect(created.error).toBeNull();
    let sent: Mail[] = [];
    try {
      const send = async () => {
        const { error } = await anon.auth.resend({
          type: 'signup',
          email,
          options: { emailRedirectTo: signupRedirectTo('http://127.0.0.1:4173', '/dashboard') }
        });
        expect(error).toBeNull();
      };
      await send();
      await mails(email, 1);
      // Auth's minimum interval between two emails to one address on the local stack.
      await new Promise((resolve) => setTimeout(resolve, 1100));
      await send();
      sent = await mails(email, 2);

      let tokenHash = '';
      for (const mail of sent) {
        expect(mail.Subject).toBe(COPY[lang].subject);
        const page = new DOMParser().parseFromString(mail.HTML, 'text/html');
        expect(
          [...page.querySelectorAll('[lang]')].map((node) => node.getAttribute('lang'))
        ).toEqual([lang]);
        expect(page.querySelector('h1')?.textContent).toBe(COPY[lang].heading);
        const links = page.querySelectorAll('a');
        expect(links).toHaveLength(1);
        expect(links[0]!.textContent).toBe(COPY[lang].cta);
        expect(mail.HTML).not.toContain('fr</');
        const url = new URL(links[0]!.getAttribute('href')!);
        expect(url.pathname).toBe('/auth/callback');
        expect(url.searchParams.get('next')).toBe('/dashboard');
        expect(url.searchParams.get('type')).toBe('signup');
        tokenHash ||= url.searchParams.get('token_hash') ?? '';
      }
      // The newest link still confirms the account.
      const verified = await anon.auth.verifyOtp({ type: 'signup', token_hash: tokenHash });
      expect(verified.error).toBeNull();
    } finally {
      if (created.data.user) await admin.auth.admin.deleteUser(created.data.user.id);
      if (sent.length)
        await fetch(`${requireTestEnv().MAILPIT_URL}/api/v1/messages`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ IDs: sent.map((mail) => mail.ID) })
        });
    }
  });

  // Why the invitation language is the fallback: signing up cannot add `padel_lang` to it.
  it('keeps the metadata of an invited account when its owner signs up', async () => {
    const { env, reason } = localSupabaseEnv();
    if (!env) throw new Error(reason);
    const admin = localAdminClient(env);
    const anon = createClient(env.url, env.key, { auth: { persistSession: false } });
    const email = `signup-invited-${crypto.randomUUID()}@example.test`;
    const invited = await admin.auth.admin.inviteUserByEmail(email, {
      data: { padel_invite_lang: 'es' }
    });
    expect(invited.error).toBeNull();
    const id = invited.data.user!.id;
    try {
      await anon.auth.signUp({
        email,
        password: 'Password123!',
        options: { data: { padel_lang: 'pt-BR' } }
      });
      const { data } = await admin.auth.admin.getUserById(id);
      expect(data.user?.user_metadata.padel_invite_lang).toBe('es');
      expect(data.user?.user_metadata).not.toHaveProperty('padel_lang');
    } finally {
      await admin.auth.admin.deleteUser(id);
    }
  });
});
