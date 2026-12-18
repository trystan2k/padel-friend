import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHASES, phaseArgs } from './integration-phases.mjs';

// CI-only integration sharding (see the integration and integration-coverage jobs in
// .github/workflows/ci.yml). Each shard is an independent runner with its own disposable test stack and
// runs `pnpm test:integration --shard=<n>/<INTEGRATION_SHARDS>`: the launcher keeps its phase order
// (audited parallel files, then serial) and Vitest's deterministic path-hash split picks this runner's
// share of every phase, so no two shards ever share a database and nothing new runs concurrently on one
// stack. New files are discovered automatically. Local CLI runs never shard.
//
//   discover <out.json>   on a shard, after the stack is up: record the full unsharded file list per phase
//   verify <dir>          on the coverage job: every shard reported, discovery agrees across shards, and
//                         the shard reports cover each phase exactly once (no file lost or duplicated)
//
// On pull requests the integration job sets INTEGRATION_HEAVY=skip, so discovery and shards both omit
// HEAVY_INTEGRATION_FILES (run nightly instead); on main pushes it is empty and every file is covered.
// Either way coverage is exactly-once over whatever the shared config discovers.
//
// Rollback: INTEGRATION_SERIAL=1 still applies per shard (one unsharded-phase report per shard), and
// setting the matrix back to one shard with this count at 1 restores a single integration runner.
export const INTEGRATION_SHARDS = 4;
export const REPORT_FILE = 'integration-report.json';
export const DISCOVERY_FILE = 'integration-discovery.json';
const ALL = 'all';

// Phases exactly as scripts/run-integration.mjs runs them; the rollback runs one unphased invocation.
export function phasesFor(env = process.env) {
  return env.INTEGRATION_SERIAL === '1' ? [ALL] : [...PHASES];
}

// Report file name the launcher writes for a phase (`integration-report.parallel.json`, ...).
export function reportFile(phase) {
  if (phase === ALL) return REPORT_FILE;
  return phaseArgs([`--outputFile.json=${REPORT_FILE}`], phase)[0].slice(
    '--outputFile.json='.length
  );
}

const toRelative = (root, file) => path.relative(root, file).split(path.sep).join('/');

function listPhase(phase, env, run) {
  const dir = mkdtempSync(path.join(tmpdir(), 'integration-discovery-'));
  const out = path.join(dir, 'files.json');
  try {
    const phaseEnv = { ...env };
    if (phase === ALL) delete phaseEnv.INTEGRATION_PHASE;
    else phaseEnv.INTEGRATION_PHASE = phase;
    const result = run(
      'pnpm',
      [
        'exec',
        'vitest',
        'list',
        '--config',
        'vitest.integration.config.ts',
        '--filesOnly',
        `--json=${out}`
      ],
      { stdio: 'inherit', env: phaseEnv }
    );
    if (result.status !== 0 || !existsSync(out)) {
      throw new Error(`vitest list failed for integration phase ${phase}`);
    }
    return JSON.parse(readFileSync(out, 'utf8')).map((entry) => entry.file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function discover({ env = process.env, root = process.cwd(), run = spawnSync } = {}) {
  const phases = {};
  for (const phase of phasesFor(env)) {
    phases[phase] = listPhase(phase, env, run)
      .map((file) => toRelative(root, file))
      .sort();
  }
  if (Object.values(phases).every((files) => files.length === 0)) {
    throw new Error('Integration discovery found no test files');
  }
  return { root, phases };
}

const readJson = (file) => {
  if (!existsSync(file)) throw new Error(`Missing ${file}`);
  return JSON.parse(readFileSync(file, 'utf8'));
};

/**
 * Checks the downloaded shard evidence: <dir>/<one subdirectory per shard>/ each holding the discovery
 * file and one JSON report per phase. Returns a summary line; throws on any gap or overlap.
 */
export function verify(dir, shards = INTEGRATION_SHARDS) {
  const shardDirs = Array.from({ length: shards }, (_, index) =>
    path.join(dir, `integration-evidence-${index + 1}`)
  );
  const evidence = shardDirs.map((shardDir) => {
    const discovery = readJson(path.join(shardDir, DISCOVERY_FILE));
    return {
      shardDir,
      discovery,
      reports: Object.fromEntries(
        Object.keys(discovery.phases).map((phase) => [
          phase,
          readJson(path.join(shardDir, reportFile(phase))).testResults.map((result) =>
            toRelative(discovery.root, result.name)
          )
        ])
      )
    };
  });
  const expected = evidence[0].discovery.phases;
  for (const { shardDir, discovery } of evidence) {
    if (JSON.stringify(discovery.phases) !== JSON.stringify(expected)) {
      throw new Error(`${shardDir} discovered a different integration file set than shard 1`);
    }
  }
  const counts = assertShardCoverage({
    expected,
    shards: evidence.map(({ shardDir, reports }) => ({ label: shardDir, reports }))
  });
  return `Integration shards cover every discovered file exactly once (${shards} shards, ${counts.join(', ')})`;
}

/**
 * Exactly-once proof: per phase, the shards' reported files (repo-relative, `reports[phase]`) equal the
 * discovered `expected[phase]` with no file reported by two shards. Throws on any gap or overlap;
 * returns the `phase=count` entries. Shared by the CI coverage job and the local two-stack launcher.
 */
export function assertShardCoverage({ expected, shards }) {
  const counts = [];
  for (const [phase, files] of Object.entries(expected)) {
    const seen = new Map();
    for (const { label, reports } of shards) {
      for (const file of reports[phase]) {
        if (seen.has(file)) {
          throw new Error(`${file} ran in ${seen.get(file)} and ${label} (phase ${phase})`);
        }
        seen.set(file, label);
      }
    }
    const missing = files.filter((file) => !seen.has(file));
    const unexpected = [...seen.keys()].filter((file) => !files.includes(file));
    if (missing.length > 0 || unexpected.length > 0) {
      throw new Error(
        `Integration phase ${phase} shard reports do not match discovery; missing: ${missing.join(', ') || 'none'}; unexpected: ${unexpected.join(', ') || 'none'}`
      );
    }
    counts.push(`${phase}=${files.length}`);
  }
  return counts;
}

export function main(argv = process.argv.slice(2)) {
  const [command, target] = argv;
  if (command === 'discover' && target) {
    writeFileSync(target, `${JSON.stringify(discover(), null, 2)}\n`);
    return;
  }
  if (command === 'verify' && target) {
    process.stdout.write(`${verify(target)}\n`);
    return;
  }
  throw new Error('Usage: ci-integration-shards.mjs discover <out.json> | verify <dir>');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(
      `[ci-integration-shards] ${error instanceof Error ? error.message : String(error)}\n`
    );
    process.exit(1);
  }
}
