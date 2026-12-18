import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertShardCoverage, discover } from './ci-integration-shards.mjs';
import { phaseArgs } from './integration-phases.mjs';
import { acquireStackLocks } from './test-stack-lock.mjs';
import { stackIdentity } from './test-stacks.mjs';

// Local two-stack integration: the whole suite as two Vitest shards at once, shard 1/2 on stack A and
// shard 2/2 on stack B. Each shard is a normal single-stack launcher run (scripts/run-integration.mjs:
// audited parallel files, then serial) on its own stack, with the same deterministic path-hash split CI
// uses (`--shard=k/n`). Both shards always run to completion: one failing never kills or hides the
// other. Afterwards the per-shard JSON reports are checked against one discovery of the full file set
// (the CI exactly-once proof), so a lost or duplicated file fails the run.
const SHARDS = [
  { stack: 'a', index: 1 },
  { stack: 'b', index: 2 }
];
const COUNT = SHARDS.length;
const LAUNCHER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'run-integration.mjs');

/** Prefixes every complete line of a stream; `flush` emits a trailing partial line. */
export function linePrefixer(prefix, write) {
  let pending = '';
  return {
    push(chunk) {
      pending += chunk;
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) write(prefix + line + '\n');
    },
    flush() {
      if (pending) write(prefix + pending + '\n');
      pending = '';
    }
  };
}

function reportPath(directory, stack, phase) {
  const base = path.join(directory, `stack-${stack}.json`);
  // The launcher writes `<name>.<phase>.json` per phase, `<name>.json` for the serial rollback (all).
  return phase === 'all' ? base : phaseArgs([`--outputFile.json=${base}`], phase)[0].slice(18);
}

function readShardReport(file, root) {
  const results = JSON.parse(readFileSync(file, 'utf8')).testResults;
  return results.map((result) => path.relative(root, result.name).split(path.sep).join('/'));
}

const seconds = (ms) => Math.round(ms / 1000);

export async function runTwoStackIntegration({
  env = process.env,
  spawnChild = spawn,
  discoverFiles = discover,
  acquireLocks = acquireStackLocks,
  readReport = readShardReport,
  makeTempDir = () => mkdtempSync(path.join(tmpdir(), 'integration-two-stack-')),
  removeDir = (dir) => rmSync(dir, { recursive: true, force: true }),
  now = Date.now,
  out = (line) => process.stdout.write(line),
  err = (line) => process.stderr.write(line),
  signalTarget = process
} = {}) {
  const started = now();
  let locks;
  try {
    locks = acquireLocks(
      SHARDS.map(({ stack }) => stack),
      { env, command: 'run-integration (two stacks)' }
    );
  } catch (error) {
    err(`[run-integration] aborting: ${error instanceof Error ? error.message : 'stacks busy'}\n`);
    return error?.exitCode ?? 2;
  }
  const directory = makeTempDir();
  try {
    // One discovery of the unsharded file set, on stack A (the config needs a live stack to load).
    let discovery;
    try {
      discovery = discoverFiles({ env: { ...env, TEST_STACK: 'a', INTEGRATION_STACKS: '1' } });
    } catch (error) {
      err(
        `[run-integration] aborting: file discovery failed (${error instanceof Error ? error.message : 'unknown'})\n`
      );
      return 1;
    }
    out(
      `[run-integration] two stacks: A shard 1/${COUNT} and B shard 2/${COUNT} run concurrently\n`
    );

    const children = [];
    const forward = (signal) => children.forEach((child) => child.kill(signal));
    const signals = ['SIGINT', 'SIGTERM'];
    for (const signal of signals) signalTarget.on(signal, forward);
    let outcomes;
    try {
      outcomes = await Promise.all(
        SHARDS.map(({ stack, index }) => {
          const label = stackIdentity(stack).label;
          const child = spawnChild(
            process.execPath,
            [
              LAUNCHER,
              `--shard=${index}/${COUNT}`,
              '--reporter=default',
              '--reporter=json',
              `--outputFile.json=${path.join(directory, `stack-${stack}.json`)}`
            ],
            {
              env: {
                ...env,
                ...locks.childEnv,
                TEST_STACK: stack,
                INTEGRATION_STACKS: '1'
              },
              stdio: ['ignore', 'pipe', 'pipe']
            }
          );
          children.push(child);
          const stdout = linePrefixer(`[${label}] `, out);
          const stderr = linePrefixer(`[${label}] `, err);
          child.stdout.setEncoding('utf8').on('data', (chunk) => stdout.push(chunk));
          child.stderr.setEncoding('utf8').on('data', (chunk) => stderr.push(chunk));
          const begin = now();
          return new Promise((resolve) => {
            const finish = (code, signal) => {
              stdout.flush();
              stderr.flush();
              resolve({
                stack,
                index,
                label,
                code: signal ? 128 : (code ?? 1),
                signal,
                seconds: seconds(now() - begin)
              });
            };
            child.once('error', () => finish(1, null));
            child.once('close', finish);
          });
        })
      );
    } finally {
      for (const signal of signals) signalTarget.off(signal, forward);
    }

    for (const outcome of outcomes) {
      out(
        `[run-integration] stack ${outcome.label} shard ${outcome.index}/${COUNT}: ${outcome.code === 0 ? 'PASS' : 'FAIL'} (exit ${outcome.code}, ${outcome.seconds}s)\n`
      );
    }
    let coverageFailed = false;
    try {
      const counts = assertShardCoverage({
        expected: discovery.phases,
        shards: outcomes.map(({ stack, label, index }) => ({
          label: `stack ${label} shard ${index}/${COUNT}`,
          reports: Object.fromEntries(
            Object.keys(discovery.phases).map((phase) => [
              phase,
              readReport(reportPath(directory, stack, phase), discovery.root)
            ])
          )
        }))
      });
      out(
        `[run-integration] shard coverage: every discovered file ran exactly once (${counts.join(', ')})\n`
      );
    } catch (error) {
      coverageFailed = true;
      err(
        `[run-integration] shard coverage FAILED: ${error instanceof Error ? error.message : String(error)}\n`
      );
    }
    out(`[run-integration] two-stack total: ${seconds(now() - started)}s\n`);
    return outcomes.find((outcome) => outcome.code !== 0)?.code ?? (coverageFailed ? 1 : 0);
  } finally {
    removeDir(directory);
    locks.release();
  }
}
