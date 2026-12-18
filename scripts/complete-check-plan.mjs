import { LOCK_OWNER_ENV } from './test-stack-lock.mjs';

// Stack plan of the local gate (scripts/complete-check.mjs). The gate owns the stack choice: it never
// inherits TEST_STACK, INTEGRATION_STACKS or a lock owner token from the caller's shell, and decides
// once, up front, whether integration runs on two stacks (A shard 1/2 + B shard 2/2) or falls back to
// one run on A. E2E and db:types always use stack A.
export const GATE_STACK_ENV = ['TEST_STACK', 'INTEGRATION_STACKS', LOCK_OWNER_ENV];
export const RESET_A_COMMAND = 'pnpm test:stack:reset --stack=a';
export const RESET_ALL_COMMAND = 'pnpm test:stack:reset --stack=all';
const A_ONLY_STAGES = ['db:types:check', 'db:reset:e2e', 'test:e2e'];

/** A copy of env without the stack selection a caller's shell may carry. */
export function stripGateStackEnv(env) {
  const stripped = { ...env };
  for (const name of GATE_STACK_ENV) delete stripped[name];
  return stripped;
}

/**
 * `probe()` is `{ available, reason }` (stack B set up, healthy, unlocked). Two-stack: reset both
 * stacks, integration requires two. Fallback: reset A only, integration forced single, with a notice
 * that names the reason and how to set stack B up.
 */
export function integrationPlan({ probe }) {
  const { available, reason } = probe();
  if (available)
    return {
      mode: 'two',
      stacks: ['a', 'b'],
      resetCommand: RESET_ALL_COMMAND,
      integrationEnv: { INTEGRATION_STACKS: '2' },
      notice: '[complete-check] integration: two stacks (A shard 1/2, B shard 2/2)',
      summary: 'two-stack'
    };
  return {
    mode: 'single',
    stacks: ['a'],
    resetCommand: RESET_A_COMMAND,
    integrationEnv: { INTEGRATION_STACKS: '1' },
    notice: `[complete-check] stack B unavailable (${reason}); integration falls back to one run on stack A. Set it up: pnpm test:stack:up --stack=b.`,
    summary: `single-stack (${reason})`
  };
}

/**
 * Locks the stacks the plan needs. The B availability probe takes and drops B's lock, so B can still
 * be taken by someone else before the gate locks it: then (two-stack plan only) the gate degrades to
 * the single-stack plan, with the lock error as the reason in its notice, instead of aborting. A busy
 * stack A is never degraded: it throws. `acquire(stacks)` returns the locks or throws.
 */
export function lockGateStacks({ plan, acquire }) {
  try {
    return { plan, locks: acquire(plan?.stacks ?? ['a']) };
  } catch (error) {
    if (plan?.mode !== 'two') throw error;
    // Throws the A-busy error when A is the problem; otherwise B was the one taken.
    const locks = acquire(['a']);
    const reason = error instanceof Error ? error.message : 'stack B is busy';
    return { plan: integrationPlan({ probe: () => ({ available: false, reason }) }), locks };
  }
}

/** Stack env a stage adds on top of the stripped gate env. */
export function stageStackEnv(stageName, plan) {
  if (stageName === 'test:integration') return plan?.integrationEnv ?? {};
  if (A_ONLY_STAGES.includes(stageName)) return { TEST_STACK: 'a' };
  return {};
}
