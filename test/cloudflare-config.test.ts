// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import configInput from '../cloudflare.config';

type Binding = { type: string; value?: string };
type WorkerShape = {
  name: string;
  entrypoint: string;
  compatibilityDate: string;
  compatibilityFlags: string[];
  observability: { enabled: boolean };
  triggers?: Array<{ type: string; schedule?: string }>;
  workersDev?: boolean;
  previewUrls?: boolean;
  env: Record<string, Binding>;
};

async function worker(mode: string | undefined): Promise<WorkerShape> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the config is a defineConfig function; the test pins its resolved shape
  const resolve = configInput as unknown as (ctx: {
    mode: string | undefined;
    isPreview: boolean;
  }) => Promise<{ worker: WorkerShape }> | { worker: WorkerShape };
  return (await resolve({ mode, isPreview: false })).worker;
}

const text = (env: Record<string, Binding>) =>
  Object.fromEntries(
    Object.entries(env)
      .filter(([, binding]) => binding.type === 'text')
      .map(([name, binding]) => [name, binding.value])
  );

// wrangler.jsonc is kept for rollback while both toolchains exist; strip its comments (outside strings).
function readWrangler() {
  const source = readFileSync('wrangler.jsonc', 'utf8').replace(
    /("(?:[^"\\]|\\.)*")|\/\/[^\n]*/g,
    (_match, string: string | undefined) => string ?? ''
  );
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- trusted repo file, shape pinned by the assertions below
  return JSON.parse(source) as {
    name: string;
    main: string;
    compatibility_date: string;
    compatibility_flags: string[];
    observability: { enabled: boolean };
    vars: Record<string, string>;
    triggers: { crons: string[] };
    env: {
      preview: {
        name: string;
        workers_dev: boolean;
        preview_urls: boolean;
        observability: { enabled: boolean };
        triggers: { crons: string[] };
        vars: Record<string, string>;
      };
    };
  };
}

afterEach(() => vi.unstubAllEnvs());

describe('cloudflare.config.ts production mode', () => {
  it('is the padel-friend Worker with today\u2019s entry, compat settings and observability', async () => {
    const production = await worker('production');
    expect(production).toMatchObject({
      name: 'padel-friend',
      entrypoint: './src/server.ts',
      compatibilityDate: '2026-09-25',
      compatibilityFlags: ['nodejs_compat'],
      observability: { enabled: true }
    });
    expect(production.workersDev).toBeUndefined();
    expect(production.previewUrls).toBeUndefined();
  });

  it('carries exactly the five public vars and the */5 cron', async () => {
    const production = await worker('production');
    expect(text(production.env)).toEqual({
      APP_ORIGIN: 'https://app.padelfriend.es',
      WEB_PUSH_VAPID_PUBLIC_KEY:
        'BJLwThvGLSIsnFbsHGCQVRXkZtDE7MQns80Eeb8HXhTH7rkVLhHJnwsIGRxKJWozQlMdKlhB8Tz8gVtjryeX6IA',
      WEB_PUSH_VAPID_KEY_ID: 'v1',
      WEB_PUSH_VAPID_SUBJECT: 'mailto:trystan2k@gmail.com',
      WEB_PUSH_ENABLED: 'true'
    });
    expect(production.triggers).toEqual([{ type: 'scheduled', schedule: '*/5 * * * *' }]);
  });

  // Open risk (PAF-255): it is unverified whether a declared secret without a value on `cf deploy`
  // would drop an existing out-of-band secret, so production declares none.
  it('declares no secret bindings, so a deploy cannot disturb out-of-band secrets', async () => {
    const production = await worker('production');
    expect(Object.values(production.env).every((binding) => binding.type === 'text')).toBe(true);
  });

  it('uses the production config when no mode is given', async () => {
    expect(await worker(undefined)).toEqual(await worker('production'));
  });

  it('equals the production values still in wrangler.jsonc (drift guard)', async () => {
    const wrangler = readWrangler();
    const production = await worker('production');
    expect(production.name).toBe(wrangler.name);
    expect(production.entrypoint).toBe(`./${wrangler.main}`);
    expect(production.compatibilityDate).toBe(wrangler.compatibility_date);
    expect(production.compatibilityFlags).toEqual(wrangler.compatibility_flags);
    expect(production.observability).toEqual(wrangler.observability);
    expect(text(production.env)).toEqual(wrangler.vars);
    expect(production.triggers?.map((trigger) => trigger.schedule)).toEqual(
      wrangler.triggers.crons
    );
  });
});

describe('cloudflare.config.ts preview mode', () => {
  it('is the separate padel-friend-preview Worker: workers.dev on, preview URLs off, no cron', async () => {
    vi.stubEnv('PREVIEW_APP_ORIGIN', 'https://padel-friend-preview.sub.workers.dev');
    const preview = await worker('preview');
    expect(preview).toMatchObject({
      name: 'padel-friend-preview',
      entrypoint: './src/server.ts',
      compatibilityDate: '2026-09-25',
      compatibilityFlags: ['nodejs_compat'],
      observability: { enabled: true },
      workersDev: true,
      previewUrls: false
    });
    expect(preview.triggers).toBeUndefined();
    expect(Object.values(preview.env).every((binding) => binding.type === 'text')).toBe(true);
  });

  it('keeps push off with empty VAPID values and takes APP_ORIGIN from PREVIEW_APP_ORIGIN', async () => {
    vi.stubEnv('PREVIEW_APP_ORIGIN', 'https://padel-friend-preview.sub.workers.dev');
    expect(text((await worker('preview')).env)).toEqual({
      APP_ORIGIN: 'https://padel-friend-preview.sub.workers.dev',
      WEB_PUSH_ENABLED: 'false',
      WEB_PUSH_VAPID_PUBLIC_KEY: '',
      WEB_PUSH_VAPID_KEY_ID: '',
      WEB_PUSH_VAPID_SUBJECT: ''
    });
  });

  it.each([undefined, ''])(
    'falls back to the undeployable placeholder origin when PREVIEW_APP_ORIGIN is %j',
    async (value) => {
      vi.stubEnv('PREVIEW_APP_ORIGIN', value);
      expect(text((await worker('preview')).env).APP_ORIGIN).toBe('https://preview.invalid');
    }
  );

  it('equals the env.preview values still in wrangler.jsonc (drift guard)', async () => {
    vi.stubEnv('PREVIEW_APP_ORIGIN', '');
    const wrangler = readWrangler().env.preview;
    const preview = await worker('preview');
    expect(preview.name).toBe(wrangler.name);
    expect(preview.workersDev).toBe(wrangler.workers_dev);
    expect(preview.previewUrls).toBe(wrangler.preview_urls);
    expect(preview.observability).toEqual(wrangler.observability);
    expect(wrangler.triggers.crons).toEqual([]);
    expect(text(preview.env)).toEqual(wrangler.vars);
  });
});

describe('cloudflare.config.ts local modes', () => {
  it('development uses a local origin, push off and a declared local service-role secret', async () => {
    const development = await worker('development');
    expect(development.name).toBe('padel-friend');
    expect(text(development.env)).toMatchObject({
      APP_ORIGIN: 'http://127.0.0.1:3000',
      WEB_PUSH_ENABLED: 'false'
    });
    expect(development.env.SUPABASE_SERVICE_ROLE_KEY).toEqual({ type: 'secret' });
  });

  it('e2e takes its bindings from the build env and never deploys as padel-friend', async () => {
    vi.stubEnv('APP_ORIGIN', 'http://127.0.0.1:4173');
    vi.stubEnv('WEB_PUSH_ENABLED', 'true');
    const e2e = await worker('e2e');
    expect(e2e.name).toBe('padel-friend-e2e');
    expect(e2e.triggers).toBeUndefined();
    expect(text(e2e.env)).toMatchObject({
      APP_ORIGIN: 'http://127.0.0.1:4173',
      WEB_PUSH_ENABLED: 'true'
    });
    expect(e2e.env.SUPABASE_SERVICE_ROLE_KEY).toEqual({ type: 'secret' });
  });
});
