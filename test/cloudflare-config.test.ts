// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import configInput from '../cloudflare.config';

type Binding = { type: string; value?: string };
type WorkerShape = {
  name: string;
  entrypoint: string;
  compatibilityDate: string;
  compatibilityFlags: string[];
  observability: Record<string, unknown>;
  triggers?: Array<{ type: string; schedule?: string }>;
  workersDev?: boolean;
  previewUrls?: boolean;
  env: Record<string, Binding>;
};

async function worker(mode: string | undefined): Promise<WorkerShape> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the config is a defineConfig function; the test pins its resolved shape
  const resolve = configInput as unknown as (ctx: {
    mode: string | undefined;
  }) => Promise<{ worker: WorkerShape }> | { worker: WorkerShape };
  return (await resolve({ mode })).worker;
}

// The dashboard settings of the `padel-friend` Worker, pinned as literals (camelCase as in `cf/config`).
const OBSERVABILITY = {
  enabled: true,
  headSamplingRate: 1,
  redactQueryString: true,
  logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
  traces: { enabled: true, headSamplingRate: 1, persist: true },
  issues: { enabled: false }
};

const text = (env: Record<string, Binding>) =>
  Object.fromEntries(
    Object.entries(env)
      .filter(([, binding]) => binding.type === 'text')
      .map(([name, binding]) => [name, binding.value])
  );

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

  // The pre-migration `wrangler.jsonc` (origin/main before PAF-255) is gone; its effective production
  // values stay pinned here as literals so the equivalence guarantee survives its removal.
  // `observability` moved on from the former `{ enabled: true }` to mirror the Worker's dashboard
  // settings, so a deploy must not revert them.
  it('keeps every effective value of the former wrangler.jsonc production deploy', async () => {
    const production = await worker('production');
    expect(production.observability).toEqual(OBSERVABILITY);
    expect({
      name: production.name,
      main: production.entrypoint,
      compatibility_date: production.compatibilityDate,
      compatibility_flags: production.compatibilityFlags,
      vars: text(production.env),
      crons: production.triggers?.map((trigger) => trigger.schedule)
    }).toEqual({
      name: 'padel-friend',
      main: './src/server.ts',
      compatibility_date: '2026-09-25',
      compatibility_flags: ['nodejs_compat'],
      vars: {
        APP_ORIGIN: 'https://app.padelfriend.es',
        WEB_PUSH_VAPID_PUBLIC_KEY:
          'BJLwThvGLSIsnFbsHGCQVRXkZtDE7MQns80Eeb8HXhTH7rkVLhHJnwsIGRxKJWozQlMdKlhB8Tz8gVtjryeX6IA',
        WEB_PUSH_VAPID_KEY_ID: 'v1',
        WEB_PUSH_VAPID_SUBJECT: 'mailto:trystan2k@gmail.com',
        WEB_PUSH_ENABLED: 'true'
      },
      crons: ['*/5 * * * *']
    });
  });
});

describe('cloudflare.config.ts preview mode', () => {
  const origin = 'https://padel-friend-preview.sub.workers.dev';

  it('is a separate Worker on workers.dev only: no version URLs, cron or extra bindings', async () => {
    vi.stubEnv('PREVIEW_APP_ORIGIN', origin);
    const preview = await worker('preview');
    expect(preview).toMatchObject({
      name: 'padel-friend-preview',
      entrypoint: './src/server.ts',
      compatibilityDate: '2026-09-25',
      compatibilityFlags: ['nodejs_compat'],
      observability: OBSERVABILITY,
      workersDev: true,
      previewUrls: false
    });
    expect(preview.triggers).toBeUndefined();
    expect(Object.keys(preview).sort()).toEqual(
      [
        'name',
        'entrypoint',
        'compatibilityDate',
        'compatibilityFlags',
        'observability',
        'workersDev',
        'previewUrls',
        'env'
      ].sort()
    );
  });

  it('declares the service-role key as the only secret so --secrets-file can upload it', async () => {
    const preview = await worker('preview');
    expect(Object.entries(preview.env).filter(([, binding]) => binding.type !== 'text')).toEqual([
      ['SUPABASE_SERVICE_ROLE_KEY', { type: 'secret' }]
    ]);
  });

  it('keeps push off with empty VAPID values and takes APP_ORIGIN from PREVIEW_APP_ORIGIN', async () => {
    vi.stubEnv('PREVIEW_APP_ORIGIN', origin);
    expect(text((await worker('preview')).env)).toEqual({
      APP_ORIGIN: origin,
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

  // Documented in INITIAL_SETUP §9: `vite dev` warns about every declared-but-absent secret and push is
  // off in development, so only the service key (read from .dev.vars) is declared.
  it('development declares only the service-role key as a secret', async () => {
    const development = await worker('development');
    expect(
      Object.entries(development.env)
        .filter(([, binding]) => binding.type === 'secret')
        .map(([name]) => name)
    ).toEqual(['SUPABASE_SERVICE_ROLE_KEY']);
    expect(text(development.env).WEB_PUSH_ENABLED).toBe('false');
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
