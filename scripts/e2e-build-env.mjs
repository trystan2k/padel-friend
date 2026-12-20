import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { TestStackEnvError, resolveTestStackEnv } from './test-stack-env.mjs';

// Single source of truth for builds and Worker bindings used by E2E (PAF-202). E2E builds select
// the `e2e` mode of cloudflare.config.ts (vite.config.ts, E2E_BUILD=true): its text bindings come
// from this env, and the service-role key is its one declared secret. `vite preview` reads local
// secrets from the root `.dev.vars.<recorded mode>` before `.dev.vars`, so writing a root
// `.dev.vars.e2e` after an E2E build makes the preview use only the test key, never a developer's
// `.dev.vars`. Any other build removes it, so a leftover file never vouches for a later build.
export const E2E_DEV_VARS_FILE = '.dev.vars.e2e';

/**
 * Resolves the test tuple from the pinned test workdir's live status and installs it into env,
 * replacing any inherited dev/stale VITE_*, DATABASE_URL, handoff or service key (an inherited value
 * is trusted only by being identical to the status-derived one). Never throws: on failure the reason is
 * returned so callers that must not go keyless can report it.
 */
export function resolveTestBuildEnv(env = process.env, exec = execFileSync) {
  try {
    // E2E and its builds run on stack A only, whatever TEST_STACK says.
    const tuple = resolveTestStackEnv(exec, 'a');
    Object.assign(env, tuple);
    return { tuple };
  } catch (error) {
    return { reason: error instanceof TestStackEnvError ? error.message : 'status failed' };
  }
}

/** The tuple, or an Error that says why none could be resolved and how to provide one. */
export function requireTestBuildEnv(env = process.env, exec = execFileSync) {
  const { tuple, reason } = resolveTestBuildEnv(env, exec);
  if (tuple) return tuple;
  throw new Error(
    `The e2e build requires the test Supabase stack (public tuple and service-role key), but it could not be resolved (${reason}). Start it with pnpm test:stack:up; the dev stack and root .env files are never used.`
  );
}

// Throwaway PUBLIC VAPID key (its private half was discarded) that lets the enrollment config read
// report Web Push as available in e2e. No private key or subject is configured, so nothing can send.
export const E2E_WEB_PUSH_ENV = {
  WEB_PUSH_ENABLED: 'true',
  WEB_PUSH_VAPID_PUBLIC_KEY:
    'BD7OaBbljzNT-T8qXAyjFDuSUf2_-pfv05bxZB1_OrzgHgV80uBt_sSLXNrA6H8f30I7GDmv0_9SYBSQsCeZjEw',
  WEB_PUSH_VAPID_KEY_ID: 'e2e-test'
};

// Trusted email-link origin of the e2e preview (src/lib/app-origin.server.ts rejects add-player
// writes without it). Must equal the Playwright baseURL/webServer origin.
export const E2E_APP_ORIGIN = 'http://127.0.0.1:4173';

/**
 * Env additions for a build (or preview) that e2e specs exercise; empty without a tuple. Vite
 * gives the process env priority over .env files for the client bundle's public pair. The DB
 * connection strings are blanked so the build cannot bake the database password.
 */
export function e2eBuildEnv(tuple) {
  return tuple
    ? {
        E2E_BUILD: 'true',
        APP_ORIGIN: E2E_APP_ORIGIN,
        VITE_SUPABASE_URL: tuple.VITE_SUPABASE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: tuple.VITE_SUPABASE_PUBLISHABLE_KEY,
        SUPABASE_SERVICE_ROLE_KEY: tuple.SUPABASE_SERVICE_ROLE_KEY,
        DATABASE_URL: '',
        INTEGRATION_SUPABASE_DB_URL: '',
        ...E2E_WEB_PUSH_ENV
      }
    : {};
}

/** Only the declared secret of the e2e mode; never copy the whole build environment. */
export function devVarsContent(tuple) {
  return 'SUPABASE_SERVICE_ROLE_KEY=' + tuple.SUPABASE_SERVICE_ROLE_KEY + '\n';
}

export function writeE2ePreviewVars(
  env = process.env,
  write = writeFileSync,
  remove = (file) => rmSync(file, { force: true })
) {
  if (env.E2E_BUILD !== 'true' || env.APP_ORIGIN !== E2E_APP_ORIGIN) {
    remove(E2E_DEV_VARS_FILE);
    return;
  }
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    // CI builds once without any secret (E2E_BUILD_KEYLESS); each E2E lane writes the key file later
    // (scripts/ci-test-env.mjs provision-e2e). Every other keyless E2E build is an error.
    if (env.E2E_BUILD_KEYLESS === 'true') {
      remove(E2E_DEV_VARS_FILE);
      return;
    }
    throw new Error('The E2E preview build requires a test service-role key.');
  }
  write(E2E_DEV_VARS_FILE, devVarsContent(env));
}

if (import.meta.main) writeE2ePreviewVars();
