import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHASES, phaseArgs } from './integration-phases.mjs';
import { TEST_ENV_NAMES, resolveTestStackEnv } from './test-stack-env.mjs';
import { acquireStackLocks } from './test-stack-lock.mjs';
import { activeTestStack, stackIdentity } from './test-stacks.mjs';

// Runs the integration suite as non-overlapping vitest invocations (see vitest.integration.config.ts):
// audited parallel-safe files first, then every other file serially. INTEGRATION_SERIAL=1 runs
// everything in one serial invocation; INTEGRATION_PHASE=parallel|serial runs only that phase.
// Push outbox and notification channel-matrix suites use default serial partition (global claims/projections).
// Extra args (file filters, reporters) go to every phase.
export { PHASES, phaseArgs };

// Vitest options whose value may be the next argument (`--reporter basic`); that value is not a file filter.
const VALUE_OPTIONS = new Set([
  '--reporter',
  '--outputFile',
  '--outputFile.json',
  '--outputFile.junit',
  '--outputFile.html',
  '--config',
  '-c',
  '--root',
  '-r',
  '--project',
  '--testNamePattern',
  '-t',
  '--shard',
  '--environment',
  '--pool',
  '--mode',
  '-m',
  '--dir',
  '--exclude',
  '--retry',
  '--bail',
  '--testTimeout',
  '--hookTimeout',
  '--maxWorkers',
  '--minWorkers'
]);

export function fileFilters(args) {
  const filters = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith('-')) {
      if (VALUE_OPTIONS.has(arg)) index += 1;
    } else {
      filters.push(arg);
    }
  }
  return filters;
}

// `--exclude` options (both forms) narrow discovery, so the pre-run count must see them too.
export function excludeArgs(args) {
  const excludes = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index].startsWith('--exclude=')) excludes.push(args[index]);
    else if (args[index] === '--exclude' && index + 1 < args.length) {
      excludes.push(args[index], args[index + 1]);
      index += 1;
    }
  }
  return excludes;
}

// Counts the test files a phase would run for this selection (file filters plus excludes);
// `vitest list` loads the same config.
export function countMatchingFiles(phaseEnv, selection, run = spawnSync) {
  const result = run(
    'pnpm',
    [
      'exec',
      'vitest',
      'list',
      '--config',
      'vitest.integration.config.ts',
      '--filesOnly',
      ...selection
    ],
    { encoding: 'utf8', env: phaseEnv }
  );
  if (result.status !== 0) return undefined;
  return result.stdout.split('\n').filter((line) => /\.test\.[cm]?[jt]sx?$/.test(line.trim()))
    .length;
}

export function runIntegration({
  args = [],
  env = process.env,
  run = spawnSync,
  countFiles = countMatchingFiles,
  resolveTestEnv = resolveTestStackEnv
} = {}) {
  const serialRollback = env.INTEGRATION_SERIAL === '1';
  const requestedPhase = env.INTEGRATION_PHASE || undefined;
  if (!serialRollback && requestedPhase !== undefined && !PHASES.includes(requestedPhase)) {
    process.stderr.write(
      `[run-integration] INTEGRATION_PHASE must be one of ${PHASES.join(', ')}; got "${requestedPhase}"\n`
    );
    return 2;
  }
  // Resolve the TEST stack tuple once (pinned test workdir) and hand it to every child, replacing any
  // inherited dev VITE_*, DATABASE_URL, handoff or service key as one unit. A missing test stack or a
  // tuple that fails validation aborts the run with a reason-only error: children never fall back to
  // their own discovery, the dev stack or root .env files.
  const baseEnv = { ...env };
  for (const name of TEST_ENV_NAMES) delete baseEnv[name];
  try {
    // The stack TEST_STACK selects (unset = A); children inherit TEST_STACK, so workers address it too.
    Object.assign(baseEnv, resolveTestEnv(undefined, activeTestStack(env).id));
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'invalid test Supabase environment';
    process.stderr.write(`[run-integration] aborting: ${reason}\n`);
    return 2;
  }
  const phases = serialRollback ? [undefined] : requestedPhase ? [requestedPhase] : PHASES;
  const filters = fileFilters(args);
  // With file filters one phase may legitimately match nothing while the other runs them, but a
  // filter set matching nothing in every phase must fail instead of passing vacuously.
  const tolerateEmptyPhase = filters.length > 0 && phases.length > 1;
  if (tolerateEmptyPhase) {
    const counts = phases.map((phase) =>
      countFiles({ ...baseEnv, INTEGRATION_PHASE: phase }, [...filters, ...excludeArgs(args)])
    );
    // An unreadable listing falls through to the real runs rather than hiding them.
    if (counts.every((count) => count === 0)) {
      process.stderr.write(
        `[run-integration] no integration test file matches: ${filters.join(' ')}\n`
      );
      return 1;
    }
  }
  let status = 0;
  for (const phase of phases) {
    const phaseEnv = { ...baseEnv };
    if (phase) phaseEnv.INTEGRATION_PHASE = phase;
    else delete phaseEnv.INTEGRATION_PHASE;
    const vitestArgs = [
      'exec',
      'vitest',
      'run',
      '--config',
      'vitest.integration.config.ts',
      ...(tolerateEmptyPhase ? ['--passWithNoTests'] : []),
      ...(phase ? phaseArgs(args, phase) : args)
    ];
    const result = run('pnpm', vitestArgs, { stdio: 'inherit', env: phaseEnv });
    // Run every phase even after a failure so one report shows every failing file.
    if (status === 0) status = result.status ?? 1;
  }
  return status;
}

// Entry point: holds the selected stack's run lock for the whole run (fail fast when it is busy),
// and passes the owner token to the vitest children so they reuse it.
export function runLockedIntegration({
  args = [],
  env = process.env,
  acquireLocks = acquireStackLocks,
  ...rest
} = {}) {
  let locks;
  try {
    locks = acquireLocks([activeTestStack(env).id], { env, command: 'run-integration' });
  } catch (error) {
    process.stderr.write(
      `[run-integration] aborting: ${error instanceof Error ? error.message : 'invalid test stack'}\n`
    );
    return error?.exitCode ?? 2;
  }
  try {
    return runIntegration({ args, env: { ...env, ...locks.childEnv }, ...rest });
  } finally {
    locks.release();
  }
}

// Whether the optional second local stack can take shard 2/2 right now: set up (its generated workdir
// exists), running and healthy, and not locked by another run. Reason-only result, never throws.
export function probeStackB({
  stackSetUp = (stack) =>
    existsSync(path.join(stackIdentity(stack).workdir, 'supabase/config.toml')),
  resolve = resolveTestStackEnv,
  acquireLocks = acquireStackLocks,
  env = process.env
} = {}) {
  if (!stackSetUp('b')) return { available: false, reason: 'stack B is not set up' };
  try {
    resolve(undefined, 'b');
  } catch {
    return { available: false, reason: 'stack B is not running' };
  }
  try {
    // Taken and dropped at once: the real hold happens in the launcher, which fails if it lost a race.
    acquireLocks(['b'], { env, command: 'run-integration probe' }).release();
  } catch (error) {
    return {
      available: false,
      reason: error instanceof Error ? error.message : 'stack B is busy'
    };
  }
  return { available: true, reason: '' };
}

const FALLBACK_HINT = 'Set up stack B: pnpm test:stack:up --stack=b (INITIAL_SETUP.md).';

/**
 * Chooses single-stack (the active stack, the historical path) or two-stack mode. Pure apart from the
 * injected probe, which only runs when a two-stack run is possible.
 *
 * INTEGRATION_STACKS: unset = auto, `1` = single, `2` = require two (never falls back silently).
 * Two stacks run the WHOLE suite: any argument (file filters, `--shard`, reporters), a pinned
 * INTEGRATION_PHASE, an explicit TEST_STACK or CI keeps the single path (CI never probes).
 */
export function planIntegrationRun({ args = [], env = process.env, probeB = probeStackB } = {}) {
  const knob = env.INTEGRATION_STACKS || undefined;
  if (knob !== undefined && knob !== '1' && knob !== '2')
    return {
      mode: 'error',
      exitCode: 2,
      message: `INTEGRATION_STACKS must be 1 or 2; got "${knob}"`
    };
  const partial =
    args.length > 0 ||
    (env.INTEGRATION_PHASE && env.INTEGRATION_SERIAL !== '1') ||
    env.TEST_STACK !== undefined;
  if (knob === '2' && partial)
    return {
      mode: 'error',
      exitCode: 2,
      message:
        'INTEGRATION_STACKS=2: two-stack mode runs the whole suite on stacks A and B; drop the arguments, INTEGRATION_PHASE and TEST_STACK'
    };
  if (knob === '1' || partial || (env.CI && knob === undefined)) return { mode: 'single' };
  const probe = probeB();
  if (probe.available) return { mode: 'two' };
  if (knob === '2')
    return {
      mode: 'error',
      exitCode: 2,
      message: `INTEGRATION_STACKS=2 needs stack B, but ${probe.reason}. ${FALLBACK_HINT}`
    };
  return {
    mode: 'single',
    notice: `stack B unavailable (${probe.reason}); running integration on stack A only. ${FALLBACK_HINT}`
  };
}

/**
 * The `pnpm test:integration` entry: plans the run, then either one locked run on the active stack or
 * (local, whole suite, stack B healthy) two concurrent shards, one per stack.
 */
export async function mainIntegration({
  args = [],
  env = process.env,
  probeB,
  runSingle = runLockedIntegration,
  runTwoStack
} = {}) {
  const plan = planIntegrationRun({ args, env, probeB });
  if (plan.mode === 'error') {
    process.stderr.write(`[run-integration] ${plan.message}\n`);
    return plan.exitCode;
  }
  if (plan.notice) process.stderr.write(`[run-integration] ${plan.notice}\n`);
  if (plan.mode === 'single') return runSingle({ args, env });
  // Imported on demand: it builds on this module and the CI shard helpers.
  const launch =
    runTwoStack ?? (await import('./run-integration-two-stack.mjs')).runTwoStackIntegration;
  return launch({ env });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(await mainIntegration({ args: process.argv.slice(2) }));
}
