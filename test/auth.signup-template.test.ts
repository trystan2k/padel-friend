import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { parseSimpleToml } from '../scripts/test-stack.mjs';
import { EMAIL_LINK_LIFETIME_HOURS } from '../src/features/auth/signup-email';

const template = await readFile('supabase/templates/confirmation.html', 'utf8');

describe('sign-up confirmation email', () => {
  it('links every language to the callback with the token hash', () => {
    const links = [...template.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    expect(links).toEqual(
      Array(3).fill('{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=signup')
    );
    for (const lang of ['en', 'es', 'pt-BR']) expect(template).toContain(`<div lang="${lang}">`);
  });

  // Sign-up metadata comes from the public API: printing it would let anyone write our emails.
  it.each(['supabase/config.toml', 'test/stack/supabase/config.toml'])(
    'only compares user metadata, never prints it, per %s',
    async (file) => {
      const config = parseSimpleToml(await readFile(file, 'utf8'));
      const subject = String(config['auth.email.template.confirmation.subject']);
      // The subject spells the same logic compactly, to fit the hosted length limit.
      for (const [text, declare, assign] of [
        [template, '{{ $lang := ', '{{ $lang = '],
        [subject, '{{$l:=', '{{$l = ']
      ] as const) {
        const close = declare.endsWith(' := ') ? ' }}' : '}}';
        const uses = text.match(/\{\{[^{}]*\.Data[^{}]*\}\}/g) ?? [];
        expect(uses.filter((use) => !use.startsWith('{{/*'))).toEqual([
          `${declare}printf "%v" .Data.padel_lang${close}`,
          `${assign}printf "%v" .Data.padel_invite_lang${close}`
        ]);
        expect(text).not.toMatch(/\{\{-? *\$l(ang)? *-?\}\}/);
      }
      // Hosted Supabase rejects a longer subject; local Auth does not enforce it.
      expect(subject.length).toBeLessThanOrEqual(255);
    }
  );

  it.each(['supabase/config.toml', 'test/stack/supabase/config.toml'])(
    'expires links when the confirm screen says, per %s',
    async (file) => {
      const config = parseSimpleToml(await readFile(file, 'utf8'));
      expect(Number(config['auth.email.otp_expiry']) / 3600).toBe(EMAIL_LINK_LIFETIME_HOURS);
      expect(config['auth.email.template.confirmation.content_path']).toBe(
        './supabase/templates/confirmation.html'
      );
    }
  );
});
