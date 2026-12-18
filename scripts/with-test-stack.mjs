import { spawnSync } from 'node:child_process';
import { constants } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_ENV_NAMES, resolveTestStackEnv } from './test-stack-env.mjs';
import { acquireStackLocks } from './test-stack-lock.mjs';

// Runs a command with the TEST Supabase tuple as its environment:
//   node scripts/with-test-stack.mjs pnpm exec playwright test
// The tuple is resolved from the pinned test workdir's status (any caller cwd), validated against the
// fixed test ports and REPLACES inherited dev VITE_*, DATABASE_URL, handoff and service-key values as
// one unit. A missing or invalid test stack aborts before the command starts, with a reason-only
// message. Exit codes and signals propagate.
export function runWithTestStack({
  argv,
  env = process.env,
  // E2E and `test:changed` run on stack A only, whatever TEST_STACK says.
  resolveEnv = () => resolveTestStackEnv(undefined, 'a'),
  run = spawnSync,
  acquireLocks = acquireStackLocks
}) {
  const [command, ...args] = argv;
  if (!command) {
    process.stderr.write('Usage: node scripts/with-test-stack.mjs <command> [args...]\n');
    return 2;
  }
  // Stack A's run lock for the whole command (fail fast before anything starts); the owner token
  // lets the command's own children (db:reset, db:types) reuse it.
  let locks;
  try {
    locks = acquireLocks(['a'], { env, command: argv.join(' ') });
  } catch (error) {
    process.stderr.write(
      '[with-test-stack] ' + (error instanceof Error ? error.message : 'stack is busy') + '\n'
    );
    return 2;
  }
  try {
    return runLocked({ command, args, env, resolveEnv, run, childEnv: locks.childEnv });
  } finally {
    locks.release();
  }
}

function runLocked({ command, args, env, resolveEnv, run, childEnv: lockEnv }) {
  let tuple;
  try {
    tuple = resolveEnv();
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'invalid test stack';
    process.stderr.write('[with-test-stack] ' + reason + '\n');
    return 2;
  }
  const childEnv = { ...env };
  for (const name of TEST_ENV_NAMES) delete childEnv[name];
  const result = run(command, args, {
    stdio: 'inherit',
    env: { ...childEnv, ...tuple, ...lockEnv, TEST_STACK: 'a' }
  });
  if (result.error) {
    process.stderr.write('[with-test-stack] could not start ' + command + '\n');
    return 127;
  }
  return result.signal ? 128 + (constants.signals[result.signal] ?? 1) : (result.status ?? 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(runWithTestStack({ argv: process.argv.slice(2) }));
}
