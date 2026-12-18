import { configDefaults, defineConfig } from 'vitest/config';
import {
  HEAVY_INTEGRATION_FILES,
  INTEGRATION_INCLUDE,
  PARALLEL_INTEGRATION_FILES,
  heavyMode
} from './integration-partition.ts';
import baseConfig from './vitest.config.ts';
import { ensureTestStackEnv, testStackOfEnv } from './scripts/test-stack-env.mjs';
import { activeTestStack } from './scripts/test-stacks.mjs';

// Every integration entrypoint (launcher worker, `vitest run`, `test:changed`) loads this config in
// the main process BEFORE any test file is collected, so module-scope fixture resolution already sees
// the validated TEST tuple. A launcher-provided valid tuple is kept; anything else (including inherited
// dev VITE_*/DATABASE_URL) is replaced as one unit by the pinned test workdir's status, and a missing
// or wrong test stack throws here, before collection and workers. The unit config never imports this.
// The active stack is A unless TEST_STACK=b (a launcher shard); workers get TEST_STACK in their env.
const testEnv = ensureTestStackEnv();
const stackId = activeTestStack().id;
if (testStackOfEnv({ ...testEnv, TEST_STACK: stackId }) !== stackId)
  throw new Error('The integration tuple does not belong to the selected test stack.');

// Integration files share one local database, so concurrency is opt-in per audited file
// (see integration-partition.ts) and phases never overlap: scripts/run-integration.mjs runs
// INTEGRATION_PHASE=parallel first, then INTEGRATION_PHASE=serial, as separate vitest invocations.
//
//   INTEGRATION_PHASE=parallel  audited files only, 2 file workers, reduced SQL pool each
//   INTEGRATION_PHASE=serial    every other file, 1 worker, full SQL pool
//   (unset)                     all files in one serial run: the original semantics
//
// Serial rollback: INTEGRATION_SERIAL=1 forces the unset behavior whatever the phase, so
// `INTEGRATION_SERIAL=1 pnpm test:integration` restores the pre-parallel execution immediately.
const phase = process.env.INTEGRATION_SERIAL === '1' ? undefined : process.env.INTEGRATION_PHASE;
if (phase !== undefined && phase !== 'parallel' && phase !== 'serial') {
  throw new Error(`INTEGRATION_PHASE must be "parallel" or "serial", got "${phase}"`);
}

// INTEGRATION_HEAVY=skip (per-PR CI) leaves HEAVY_INTEGRATION_FILES out; =only (nightly) runs just them.
// Unset (local gate) runs everything.
const heavy = heavyMode(process.env.INTEGRATION_HEAVY);
const heavyInclude = heavy === 'only' ? [...HEAVY_INTEGRATION_FILES] : [INTEGRATION_INCLUDE];
const heavyExclude = heavy === 'skip' ? [...HEAVY_INTEGRATION_FILES] : [];

const phaseTest =
  phase === 'parallel'
    ? {
        include: [...PARALLEL_INTEGRATION_FILES],
        fileParallelism: true,
        maxWorkers: 2,
        // 2 workers x 5 pooled sessions stays within the SQL transport ceiling of 10 per process pair.
        env: { SQL_TRANSPORT_POOL_MAX: process.env.SQL_TRANSPORT_POOL_MAX ?? '5' }
      }
    : phase === 'serial'
      ? {
          include: heavyInclude,
          exclude: [...configDefaults.exclude, ...PARALLEL_INTEGRATION_FILES, ...heavyExclude],
          fileParallelism: false,
          maxWorkers: 1
        }
      : {
          include: heavyInclude,
          exclude: [...configDefaults.exclude, ...heavyExclude],
          fileParallelism: false
        };

export default defineConfig({
  ...baseConfig,
  test: {
    ...baseConfig.test,
    globalSetup: ['./test/helpers/result-repair-scheduler-setup.ts'],
    // DB-bound integration RPCs average ~3s locally and slower on CI runners; 5s caused multi-file contention flakes.
    testTimeout: 15_000,
    hookTimeout: 15_000,
    // Retries must not hide instability in the parallelization proof.
    retry: 0,
    repeats: 0,
    ...phaseTest,
    env: { ...testEnv, TEST_STACK: stackId, ...phaseTest.env }
  }
});
