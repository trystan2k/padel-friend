import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { StackLockError, acquireStackLocks } from './test-stack-lock.mjs';
import { STACK_IDS, ensureStackWorkdir, stackIdentity } from './test-stacks.mjs';

// Lifecycle for the isolated TEST Supabase stack (second CLI project, see test/stack/supabase).
// Every CLI call pins the absolute test workdir and runs without a shell; target overrides are
// refused so a lifecycle command can never address the dev stack (root supabase/ project).
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Stack identities live in scripts/test-stacks.mjs. These exports are the stack-A aliases (the CI,
// E2E and release callers' stack); active-stack callers use activeTestStack()/stackIdentity().
const stackA = stackIdentity('a');
export const TEST_WORKDIR = stackA.workdir;
export const TEST_PROJECT_ID = stackA.projectId;
export const TEST_API_URL = stackA.apiUrl;
export const TEST_CONFIG = stackA.config;
export const VERBS = ['up', 'down', 'reset'];
// Opt-in start profiles, selected only through TEST_STACK_PROFILE (unset = full local stack). ci-lean
// skips the containers no test path uses: Studio and its postgres-meta backend (gen types queries
// Postgres in-process) and the Logflare/Vector analytics pair. --exclude values are the installed
// CLI's container keys; the CLI only warns on an unknown key, so the list is pinned by the tests.
// db reset restarts only existing storage/auth/realtime/pooler containers, so excluded services
// stay down across resets.
export const START_PROFILES = {
  'ci-lean': ['studio', 'postgres-meta', 'logflare', 'vector']
};

const FORBIDDEN_ENV = ['SUPABASE_WORKDIR'];
const CLI_DIAGNOSTIC_LINES = 20;

export class TestStackError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'TestStackError';
    this.exitCode = exitCode;
  }
}

function parseValue(raw) {
  const value = raw.replace(/\s+#.*$/, '').trim();
  if (value.startsWith('[')) return [...value.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
  const quoted = /^"(.*)"$/.exec(value);
  if (quoted) return quoted[1];
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+$/.test(value)) return Number(value);
  return value;
}

// Narrow reader for this repo's simple Supabase config: flat "section.key" map, top-level keys
// bare. Handles scalars and (multi-line) string arrays only; it is not a general TOML parser.
export function parseSimpleToml(text) {
  const values = {};
  let section = '';
  let pending = null;
  for (const line of text.split(/\r?\n/)) {
    if (pending) {
      pending.raw += line;
      if (line.includes(']')) {
        values[pending.key] = parseValue(pending.raw);
        pending = null;
      }
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const header = /^\[([^\]]+)\]/.exec(trimmed);
    if (header) {
      section = header[1].trim();
      continue;
    }
    const entry = /^([A-Za-z0-9_.-]+)\s*=\s*(.*)$/.exec(trimmed);
    if (!entry) continue;
    const key = section ? section + '.' + entry[1] : entry[1];
    if (entry[2].startsWith('[') && !entry[2].includes(']')) pending = { key, raw: entry[2] };
    else values[key] = parseValue(entry[2]);
  }
  return values;
}

export async function readTestConfig(workdir = TEST_WORKDIR) {
  return parseSimpleToml(await readFile(path.join(workdir, 'supabase/config.toml'), 'utf8'));
}

export function assertTestConfig(config, stack = 'a') {
  const identity = stackIdentity(stack);
  const drifted = Object.entries(identity.config)
    .filter(([key, expected]) => config[key] !== expected)
    .map(([key]) => key);
  if (drifted.length)
    throw new TestStackError(
      'Test stack config drifted from the fixed contract (' +
        drifted.join(', ') +
        '). Restore ' +
        path.relative(repoRoot, identity.workdir) +
        '/supabase/config.toml.'
    );
}

// Reason-only text: strips local keys, JWTs and credentialed URLs, keeps the last few lines.
export function sanitize(text) {
  return String(text)
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted]')
    .replace(/sb_(?:publishable|secret)_[\w-]+/g, '[redacted]')
    .replace(/postgres(?:ql)?:\/\/\S+/g, 'postgresql://[redacted]')
    .replace(/^(\s*\w*(?:KEY|SECRET|PASSWORD|TOKEN)\w*\s*[=:]\s*)\S+/gim, '$1[redacted]')
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .slice(-CLI_DIAGNOSTIC_LINES)
    .join('\n');
}

/** Args (after `pnpm`) of a Supabase CLI call pinned to one indexed stack's absolute workdir. */
export function stackCliArgs(stack, ...command) {
  return ['exec', 'supabase', '--workdir', stackIdentity(stack).workdir, ...command];
}

export function cliArgs(...command) {
  return stackCliArgs('a', ...command);
}

const STACK_SELECTOR = /^--stack=(.*)$/;
const SELECTOR_VALUES = [...STACK_IDS, 'all'];

// `<verb> [--stack=a|b|all]`. Nothing else is accepted: the target is one of the indexed stacks and
// the flags are fixed. `stack` is undefined when no selector was given (per-verb default applies).
export function parseArgs(argv, env = process.env) {
  const [verb, ...rest] = argv;
  if (!VERBS.includes(verb))
    throw new TestStackError(
      'Usage: node scripts/test-stack.mjs <' + VERBS.join('|') + '> [--stack=a|b|all]',
      2
    );
  const selectors = rest.filter((arg) => STACK_SELECTOR.test(arg));
  const extra = rest.length - selectors.length + Math.max(0, selectors.length - 1);
  if (extra)
    throw new TestStackError(
      'Refusing extra arguments (' + extra + '): the test stack target and flags are fixed.',
      2
    );
  const ambient = FORBIDDEN_ENV.find((name) => env[name]);
  if (ambient)
    throw new TestStackError('Refusing ambient ' + ambient + ': the test workdir is fixed.', 2);
  const stack = selectors.length ? STACK_SELECTOR.exec(selectors[0])[1] : undefined;
  if (stack !== undefined && !SELECTOR_VALUES.includes(stack))
    throw new TestStackError(
      'Unknown --stack value (expected one of: ' + SELECTOR_VALUES.join(', ') + ').',
      2
    );
  return { verb, stack };
}

// `start` args for the stack's profile. Stack A takes the opt-in TEST_STACK_PROFILE (unset = full
// local stack); an indexed stack with its own profile (B: ci-lean) always uses it. An unknown
// profile fails closed instead of silently starting the full stack.
export function startArgs(env = process.env, stack = 'a') {
  const identity = stackIdentity(stack);
  const profile = identity.profile ?? env.TEST_STACK_PROFILE;
  if (!profile) return ['start'];
  if (!Object.hasOwn(START_PROFILES, profile))
    throw new TestStackError(
      'Unknown TEST_STACK_PROFILE (expected one of: ' +
        Object.keys(START_PROFILES).join(', ') +
        ').',
      2
    );
  return ['start', '--exclude', START_PROFILES[profile].join(',')];
}

function run(command, args, { cwd }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
    const forward = (signal) => child.kill(signal);
    const signals = ['SIGINT', 'SIGTERM'];
    for (const signal of signals) process.on(signal, forward);
    const cleanup = () => signals.forEach((signal) => process.off(signal, forward));
    child.once('error', (error) => {
      cleanup();
      reject(error);
    });
    child.once('close', (code, signal) => {
      cleanup();
      resolve({ code, signal, stdout, stderr });
    });
  });
}

function exitCodeOf(result) {
  return result.signal ? 128 + (constants.signals[result.signal] ?? 1) : (result.code ?? 1);
}

async function cli(runProcess, stack, command) {
  return runProcess('pnpm', stackCliArgs(stack, ...command), { cwd: repoRoot });
}

// "Test stack" names stack A (the long-standing default); other stacks say which one failed.
const stackNoun = (stack) =>
  stack === 'a' ? 'Test stack' : 'Test stack ' + stackIdentity(stack).label;

function assertSucceeded(result, action, stack = 'a') {
  if (result.signal || result.code !== 0) {
    const detail = sanitize(result.stderr || result.stdout);
    throw new TestStackError(
      stackNoun(stack) +
        ' ' +
        action +
        ' failed (' +
        (result.signal ? 'signal ' + result.signal : 'exit ' + result.code) +
        ').' +
        (detail ? '\n' + detail : ''),
      exitCodeOf(result)
    );
  }
}

// Healthy = CLI status succeeds and reports the fixed test API/DB endpoints. Reason-only errors.
export function assertHealthyStatus(stdout, stack = 'a') {
  const identity = stackIdentity(stack);
  const status = parseEnv(stdout);
  let dbUrl;
  try {
    dbUrl = new URL(status.DB_URL ?? '');
  } catch {
    dbUrl = null;
  }
  if (status.API_URL !== identity.apiUrl)
    throw new TestStackError(stackNoun(stack) + ' status reports an unexpected API endpoint.');
  if (
    !dbUrl ||
    dbUrl.hostname !== '127.0.0.1' ||
    dbUrl.port !== String(identity.ports.db) ||
    dbUrl.pathname !== '/postgres'
  )
    throw new TestStackError(stackNoun(stack) + ' status reports an unexpected database endpoint.');
}

async function readStatus(runProcess, stack) {
  return cli(runProcess, stack, ['status', '-o', 'env']);
}

async function validateHealthy(runProcess, sleep, stack, attempts = 15) {
  for (let attempt = 1; ; attempt += 1) {
    const result = await readStatus(runProcess, stack);
    if (!result.signal && result.code === 0) {
      // Endpoint drift is not a startup race: fail closed immediately.
      assertHealthyStatus(result.stdout, stack);
      return;
    }
    if (result.signal || attempt >= attempts) assertSucceeded(result, 'status check', stack);
    await sleep(1000);
  }
}

const notRunning = (stack) =>
  new TestStackError(
    stack === 'a'
      ? 'Test stack is not running. Run pnpm test:stack:up first.'
      : stackNoun(stack) +
          ' (' +
          stackIdentity(stack).projectId +
          ') is not running. Run pnpm test:stack:up --stack=' +
          stack +
          ' first.'
  );

// Whether stack B was ever set up on this machine: its generated workdir exists.
const defaultStackSetUp = (stack) =>
  existsSync(path.join(stackIdentity(stack).workdir, 'supabase/config.toml'));

async function upStack({ stack, runProcess, log, readConfig, sleep, env, ensureWorkdir }) {
  const identity = await prepareStack({ stack, readConfig, ensureWorkdir });
  const start = startArgs(env, stack);
  const started = await cli(runProcess, stack, start);
  if (!started.signal && started.code !== 0) {
    // A killed reset can leave a partial project (missing DB, live gateway/realtime).
    // CLI start cannot always reconcile those containers. Stop THIS project only,
    // retaining its volumes, then give the normal start path one recovery attempt.
    log(stackNoun(stack) + ' start incomplete; recovering test project only (volumes kept).');
    assertSucceeded(await cli(runProcess, stack, ['stop']), 'recovery stop', stack);
    assertSucceeded(await cli(runProcess, stack, start), 'recovery start', stack);
  } else assertSucceeded(started, 'start', stack);
  await validateHealthy(runProcess, sleep, stack);
  log(stackNoun(stack) + ' up (' + identity.projectId + ', API ' + identity.apiUrl + ').');
}

async function downStack({ stack, runProcess, log, readConfig, ensureWorkdir }) {
  const identity = await prepareStack({ stack, readConfig, ensureWorkdir });
  assertSucceeded(await cli(runProcess, stack, ['stop']), 'stop', stack);
  log(stackNoun(stack) + ' stopped (' + identity.projectId + '); data volumes kept.');
}

async function resetStack({ stack, runProcess, log, readConfig, sleep, ensureWorkdir }) {
  const identity = await prepareStack({ stack, readConfig, ensureWorkdir });
  const status = await readStatus(runProcess, stack);
  if (status.signal || status.code !== 0) throw notRunning(stack);
  assertSucceeded(await cli(runProcess, stack, ['db', 'reset', '--local']), 'reset', stack);
  await validateHealthy(runProcess, sleep, stack);
  log(stackNoun(stack) + ' reset (' + identity.projectId + '): migrations and seed applied.');
}

// Generated stacks get their workdir rendered first; then the on-disk config must match the contract.
async function prepareStack({ stack, readConfig, ensureWorkdir }) {
  const identity = ensureWorkdir(stack);
  assertTestConfig(await readConfig(identity.workdir), stack);
  return identity;
}

const OPERATIONS = { up: upStack, down: downStack, reset: resetStack };

/**
 * `up|down|reset [--stack=a|b|all]`. Defaults: `up`/`down` act on A; `reset` resets A (required)
 * and, best-effort and concurrently, B when B was set up and is running: B never set up is skipped
 * silently (CI and single-stack developers see no change), B set up but down is skipped with one
 * line. Explicit `--stack=b|all` fails on any B problem. `up --stack=all` starts A then B
 * sequentially (no doubled start spike); `reset --stack=all` runs both resets concurrently.
 */
export async function runTestStack(
  argv,
  {
    env = process.env,
    runProcess = run,
    log = console.log,
    readConfig = readTestConfig,
    ensureWorkdir = ensureStackWorkdir,
    stackSetUp = defaultStackSetUp,
    acquireLocks = acquireStackLocks,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  } = {}
) {
  const { verb, stack: selector } = parseArgs(argv, env);
  const operation = OPERATIONS[verb];
  const context = { runProcess, readConfig, sleep, env, ensureWorkdir };
  const run1 = (stack, logger = log) => operation({ ...context, stack, log: logger });
  const prefixed = (stack) => (line) => log('[' + stackIdentity(stack).label + '] ' + line);
  const lockOptions = { env, command: 'test-stack ' + argv.join(' ') };
  const settle = async (jobs) => {
    const results = await Promise.allSettled(jobs);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  };

  // Every stack the command acts on is locked for its whole duration (fail fast when busy).
  const targets = selector === 'all' ? STACK_IDS : [selector ?? 'a'];
  let locks;
  try {
    locks = acquireLocks(targets, lockOptions);
  } catch (error) {
    if (error instanceof StackLockError) throw new TestStackError(error.message, error.exitCode);
    throw error;
  }
  try {
    if (selector === undefined && verb === 'reset') {
      // Default reset: A required, B best-effort. Never set up: silent. Set up but busy or down: skip.
      if (!stackSetUp('b')) return await run1('a');
      let bLock;
      try {
        bLock = acquireLocks(['b'], { ...lockOptions, owner: locks.owner });
      } catch (error) {
        if (!(error instanceof StackLockError)) throw error;
        log('[test-stack] stack B skipped: ' + error.message);
        return await run1('a');
      }
      try {
        await settle([
          run1('a', prefixed('a')),
          readStatus(runProcess, 'b').then((status) => {
            if (!status.signal && status.code === 0) return run1('b', prefixed('b'));
            log('[test-stack] stack B skipped: not running (pnpm test:stack:up --stack=b).');
            return undefined;
          })
        ]);
      } finally {
        bLock.release();
      }
      return undefined;
    }
    if (targets.length === 1) return await run1(targets[0]);
    // reset --stack=all: both at once. up/down: one stack at a time; `up` stops at the first
    // failure, `down` still tries every stack.
    if (verb === 'reset') return await settle(targets.map((stack) => run1(stack, prefixed(stack))));
    let firstError;
    for (const stack of targets) {
      try {
        await run1(stack, prefixed(stack));
      } catch (error) {
        if (verb === 'up') throw error;
        firstError ??= error;
      }
    }
    if (firstError) throw firstError;
    return undefined;
  } finally {
    locks.release();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runTestStack(process.argv.slice(2)).catch((error) => {
    console.error(
      error instanceof TestStackError
        ? error.message
        : 'Test stack failed: ' + sanitize(error.message)
    );
    process.exitCode = error.exitCode ?? 1;
  });
}
