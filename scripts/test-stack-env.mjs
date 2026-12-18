import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { sanitize, stackCliArgs } from './test-stack.mjs';
import { STACK_IDS, activeTestStack, stackIdentity } from './test-stacks.mjs';

// Single resolver for the authoritative TEST backend tuple. Resolves the active test stack's own
// `supabase status -o env` through its pinned workdir (captured stdout, no shell eval), validates it
// against that stack's fixed ports and exposes it as in-memory env. The active stack is A unless
// TEST_STACK=b selects the second indexed stack (scripts/test-stacks.mjs). It never reads root
// .env* files or the dev stack, and never falls back to either: missing or invalid input throws a
// reason-only error (no key, password or URL value is ever echoed).
export const TEST_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Stack-A aliases (CI/E2E/release callers); the active stack's values come from activeTestStack().
const stackA = stackIdentity('a');
export const TEST_DB_PORT = String(stackA.ports.db);
export const TEST_DB_NAME = 'postgres';
export const TEST_DB_CONTAINER = stackA.dbContainer;

// Status key -> env name. DB_URL feeds two names (app/SQL tuple and the private launcher handoff).
export const TEST_ENV_MAP = {
  API_URL: ['VITE_SUPABASE_URL'],
  PUBLISHABLE_KEY: ['VITE_SUPABASE_PUBLISHABLE_KEY'],
  DB_URL: ['DATABASE_URL', 'INTEGRATION_SUPABASE_DB_URL'],
  SERVICE_ROLE_KEY: ['SUPABASE_SERVICE_ROLE_KEY'],
  MAILPIT_URL: ['MAILPIT_URL']
};
export const TEST_ENV_NAMES = Object.values(TEST_ENV_MAP).flat();

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export class TestStackEnvError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TestStackEnvError';
  }
}

const isPlaceholder = (value) => /^(replace-with|your[-_])/i.test(value);

function parseUrl(name, value, protocols) {
  if (!value) throw new TestStackEnvError(name + ' is missing');
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new TestStackEnvError(name + ' is invalid');
  }
  if (!protocols.includes(url.protocol))
    throw new TestStackEnvError(name + ' has an unsupported scheme');
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase()))
    throw new TestStackEnvError(name + ' must target a loopback host');
  if (url.search !== '' || url.hash !== '')
    throw new TestStackEnvError(name + ' must not carry parameters');
  return url;
}

function assertPort(name, url, port, label) {
  if (url.port !== String(port))
    throw new TestStackEnvError(name + ' must target the test ' + label + ' port');
}

// The stack TEST_STACK selects (unset = A). An invalid value fails closed with a reason-only error.
function selectedStack(env) {
  try {
    return activeTestStack(env);
  } catch (error) {
    throw new TestStackEnvError(error instanceof Error ? error.message : 'TEST_STACK is invalid');
  }
}

function assertKey(name, value) {
  if (!value || isPlaceholder(value)) throw new TestStackEnvError(name + ' is missing');
}

// The stack the tuple's endpoints belong to: the API port selects it, and the database and Mailpit
// ports must belong to that same stack (a mixed A/B tuple, an unknown or a dev port is refused).
function stackOfTuple(env) {
  const api = parseUrl('VITE_SUPABASE_URL', env.VITE_SUPABASE_URL, ['http:', 'https:']);
  const stack = STACK_IDS.map(stackIdentity).find(
    (candidate) => String(candidate.ports.api) === api.port
  );
  if (!stack) throw new TestStackEnvError('VITE_SUPABASE_URL must target the test API port');
  const mail = parseUrl('MAILPIT_URL', env.MAILPIT_URL, ['http:']);
  assertPort('MAILPIT_URL', mail, stack.ports.mail, 'Mailpit');
  for (const name of ['DATABASE_URL', 'INTEGRATION_SUPABASE_DB_URL']) {
    const db = parseUrl(name, env[name], ['postgres:', 'postgresql:']);
    assertPort(name, db, stack.ports.db, 'database');
    if (db.pathname !== '/' + TEST_DB_NAME)
      throw new TestStackEnvError(name + ' must target the ' + TEST_DB_NAME + ' database');
  }
  return stack;
}

/**
 * Validates a complete test tuple (all six names, used together). The tuple must belong to exactly
 * one indexed stack and that stack must be the one TEST_STACK selects (unset = A), so a B tuple can
 * never reach code that addresses A. Returns the normalized tuple or throws a reason-only
 * TestStackEnvError naming the offending variable, never its value.
 */
export function validateTestEnv(env) {
  const selected = selectedStack(env);
  const stack = stackOfTuple(env);
  if (stack.id !== selected.id)
    throw new TestStackEnvError(
      'Test endpoints belong to stack ' +
        stack.label +
        ' but TEST_STACK selects stack ' +
        selected.label
    );
  if (env.DATABASE_URL !== env.INTEGRATION_SUPABASE_DB_URL)
    throw new TestStackEnvError('DATABASE_URL and INTEGRATION_SUPABASE_DB_URL disagree');
  assertKey('VITE_SUPABASE_PUBLISHABLE_KEY', env.VITE_SUPABASE_PUBLISHABLE_KEY);
  assertKey('SUPABASE_SERVICE_ROLE_KEY', env.SUPABASE_SERVICE_ROLE_KEY);
  return Object.fromEntries(TEST_ENV_NAMES.map((name) => [name, env[name]]));
}

/** The indexed stack id (a|b) a valid test tuple targets. Same refusals as validateTestEnv. */
export function testStackOfEnv(env) {
  validateTestEnv(env);
  return stackOfTuple(env).id;
}

/** Maps captured status stdout to the tuple validated for `stack` (every value from one status). */
export function testEnvFromStatus(stdout, stack = activeTestStack().id) {
  const status = parseEnv(stdout);
  const mapped = { TEST_STACK: stack };
  for (const [statusKey, names] of Object.entries(TEST_ENV_MAP))
    for (const name of names) mapped[name] = (status[statusKey] ?? '').trim();
  return validateTestEnv(mapped);
}

/** Args (after `pnpm`) of a CLI call pinned to the active stack's absolute workdir. */
export function testCliArgs(...command) {
  return stackCliArgs(activeTestStack().id, ...command);
}

/**
 * Command of a one-shot local SQL query on the active test stack's database, pinned to its
 * absolute workdir. Runs the installed Supabase launcher with the current node instead of `pnpm exec`: the
 * per-call pnpm wrapper adds startup cost and rewrites a signal-killed child's exit status, while
 * the launcher selects the platform binary, inherits stdio and forwards SIGINT/SIGTERM/SIGHUP.
 */
export function testQueryCommand(sql) {
  const launcher = createRequire(import.meta.url).resolve('supabase/dist/supabase.js');
  return {
    command: process.execPath,
    args: [
      launcher,
      '--workdir',
      activeTestStack().workdir,
      'db',
      'query',
      '--local',
      '--output-format',
      'json',
      sql
    ]
  };
}

/** Options every test CLI call shares: cwd is the repo root whatever the caller's cwd is. */
export const TEST_CLI_OPTIONS = { cwd: TEST_REPO_ROOT };

/**
 * Runs the pinned test `status -o env` and returns the validated tuple. Fails closed with a
 * reason-only error when the test stack is not running or reports anything unexpected.
 */
export function resolveTestStackEnv(exec = execFileSync, stack = activeTestStack().id) {
  let output;
  try {
    output = exec('pnpm', stackCliArgs(stack, 'status', '-o', 'env'), {
      ...TEST_CLI_OPTIONS,
      encoding: 'utf8',
      timeout: 20_000,
      maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (error) {
    const detail = sanitize(typeof error?.stderr === 'string' ? error.stderr : '');
    throw new TestStackEnvError(
      'Test Supabase stack is unavailable. Run pnpm test:stack:up' +
        (stack === 'a' ? '' : ' --stack=' + stack) +
        ' first.' +
        (detail ? '\n' + detail : '')
    );
  }
  return testEnvFromStatus(output, stack);
}

/**
 * Installs the authoritative test tuple into env at a test entrypoint (integration Vitest config,
 * Playwright config). The live test stack's status is ALWAYS the authority (one pinned CLI call), so a
 * missing stack fails here before collection or workers whatever the ambient env holds.
 *
 * An ambient tuple is only a launcher handoff: a complete test-shaped tuple must equal the live status
 * exactly (stale or mixed credentials throw a reason-only error naming no value). An ambient env that is
 * incomplete or not test-shaped (e.g. an inherited dev Supabase URL, DATABASE_URL or service key) is discarded and
 * replaced as one unit, never merged.
 */
export function ensureTestStackEnv(
  env = process.env,
  exec = execFileSync,
  { stack = selectedStack(env).id } = {}
) {
  const live = resolveTestStackEnv(exec, stack);
  let ambient;
  try {
    ambient = validateTestEnv({ ...env, TEST_STACK: stack });
  } catch {
    // Not a usable test tuple: nothing to authenticate, the live status replaces it.
  }
  if (ambient) {
    const stale = TEST_ENV_NAMES.filter((name) => ambient[name] !== live[name]);
    if (stale.length > 0)
      throw new TestStackEnvError(
        'Ambient test environment does not match the running test stack (' +
          stale.join(', ') +
          '). Unset it or restart through pnpm test:integration / pnpm test:e2e.'
      );
  }
  // TEST_STACK travels with the tuple so workers and child processes address the same stack.
  Object.assign(env, live, { TEST_STACK: stack });
  return live;
}

/**
 * Value of NAME in a baked dist/server/.dev.vars, or undefined. The Cloudflare plugin writes values
 * single-quoted (double-quoted when they contain a single quote), so both pairs are unwrapped; comparing
 * the raw text would never match the live tuple.
 */
export function readDevVarsValue(text, name) {
  const raw = new RegExp('^' + name + '=(.+)$', 'm').exec(text)?.[1]?.trim();
  return raw?.replace(/^(['"])(.*)\1$/, '$2');
}

/** The validated tuple already present in env (no CLI call). Throws when absent or wrong stack. */
export function requireTestEnv(env = process.env) {
  try {
    return validateTestEnv(env);
  } catch (error) {
    throw new TestStackEnvError(
      (error instanceof Error ? error.message : 'Test stack environment is invalid') +
        ' (run through a test entrypoint such as pnpm test:integration or pnpm test:e2e)'
    );
  }
}
