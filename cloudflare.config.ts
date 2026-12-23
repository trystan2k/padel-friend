import { bindings, defineConfig, triggers } from 'cf/config';

// One complete config per mode (no inheritance between modes):
// - production (default for `vite build`): the `padel-friend` Worker with the cron sweep.
// - preview (`vite build --mode preview`): the on-demand PR preview, a separate Worker
//   `padel-friend-preview` deployed with `cf deploy --prebuilt` (docs/preview-runbook.md). Served on
//   workers.dev only, push off, no cron, route, domain or resource binding. APP_ORIGIN comes from
//   PREVIEW_APP_ORIGIN at build time; the placeholder is undeployable and
//   scripts/preview-deploy-guard.mjs rejects it. The only secret is the service-role key, which
//   must be declared to be uploaded from `--secrets-file` (undeclared keys are dropped).
// - e2e (`E2E_BUILD=true`, see vite.config.ts): throwaway Worker whose bindings come from
//   scripts/e2e-build-env.mjs through process.env.
// - development (`vite dev`): local origin and local-only secrets.
//
// Secrets: `bindings.secret()` is read from `.dev.vars.<mode>` / `.dev.vars` by vite dev/preview
// only; local files never override text bindings. Production deliberately does NOT declare
// SUPABASE_SERVICE_ROLE_KEY or the VAPID private keys: they are set out of band (`cf workers secrets
// update`), and it is unverified whether a declared secret without a value would drop an existing
// one on `cf deploy`. Revisit after the first real production deploy (PAF-255).
const base = {
  compatibilityDate: '2026-09-25',
  compatibilityFlags: ['nodejs_compat'],
  entrypoint: './src/server.ts',
  // Mirrors the dashboard settings of the `padel-friend` Worker so a deploy does not revert them.
  // Keys are camelCase in `cf/config` (`issues` is the dashboard's `issue_detection`). Query strings
  // are redacted (`redactQueryString: true`, stricter than the dashboard value) so the PKCE
  // `code`/`state` on `/auth/callback` never reach logs. Full sampling (`headSamplingRate: 1`) is a
  // deliberate choice while usage is low; lower it when cost or volume matters.
  observability: {
    enabled: true,
    headSamplingRate: 1,
    redactQueryString: true,
    logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
    traces: { enabled: true, headSamplingRate: 1, persist: true },
    issues: { enabled: false }
  }
};

export default defineConfig(({ mode }) => {
  if (mode === 'preview') {
    return {
      worker: {
        ...base,
        name: 'padel-friend-preview',
        workersDev: true,
        previewUrls: false,
        env: {
          APP_ORIGIN: bindings.text(process.env.PREVIEW_APP_ORIGIN || 'https://preview.invalid'),
          WEB_PUSH_ENABLED: bindings.text('false'),
          WEB_PUSH_VAPID_PUBLIC_KEY: bindings.text(''),
          WEB_PUSH_VAPID_KEY_ID: bindings.text(''),
          WEB_PUSH_VAPID_SUBJECT: bindings.text(''),
          SUPABASE_SERVICE_ROLE_KEY: bindings.secret()
        }
      }
    };
  }

  if (mode === 'e2e') {
    return {
      worker: {
        ...base,
        name: 'padel-friend-e2e',
        env: {
          APP_ORIGIN: bindings.text(process.env.APP_ORIGIN ?? ''),
          WEB_PUSH_ENABLED: bindings.text(process.env.WEB_PUSH_ENABLED ?? 'false'),
          WEB_PUSH_VAPID_PUBLIC_KEY: bindings.text(process.env.WEB_PUSH_VAPID_PUBLIC_KEY ?? ''),
          WEB_PUSH_VAPID_KEY_ID: bindings.text(process.env.WEB_PUSH_VAPID_KEY_ID ?? ''),
          SUPABASE_SERVICE_ROLE_KEY: bindings.secret()
        }
      }
    };
  }

  const production = {
    APP_ORIGIN: bindings.text('https://app.padelfriend.es'),
    WEB_PUSH_VAPID_PUBLIC_KEY: bindings.text(
      'BJLwThvGLSIsnFbsHGCQVRXkZtDE7MQns80Eeb8HXhTH7rkVLhHJnwsIGRxKJWozQlMdKlhB8Tz8gVtjryeX6IA'
    ),
    WEB_PUSH_VAPID_KEY_ID: bindings.text('v1'),
    WEB_PUSH_VAPID_SUBJECT: bindings.text('mailto:trystan2k@gmail.com'),
    WEB_PUSH_ENABLED: bindings.text('true')
  };

  if (mode === 'development') {
    return {
      worker: {
        ...base,
        name: 'padel-friend',
        triggers: [triggers.scheduled({ schedule: '*/5 * * * *' })],
        env: {
          ...production,
          APP_ORIGIN: bindings.text('http://127.0.0.1:3000'),
          WEB_PUSH_ENABLED: bindings.text('false'),
          SUPABASE_SERVICE_ROLE_KEY: bindings.secret()
        }
      }
    };
  }

  return {
    worker: {
      ...base,
      name: 'padel-friend',
      triggers: [triggers.scheduled({ schedule: '*/5 * * * *' })],
      env: production
    }
  };
});
