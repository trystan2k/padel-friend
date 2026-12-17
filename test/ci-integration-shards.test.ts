import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  HEAVY_INTEGRATION_FILES,
  PARALLEL_INTEGRATION_FILES,
  heavyMode
} from '../integration-partition';
import {
  DISCOVERY_FILE,
  INTEGRATION_SHARDS,
  discover,
  main,
  phasesFor,
  reportFile,
  verify
} from '../scripts/ci-integration-shards.mjs';

const ROOT = '/runner/work/repo';
const abs = (file: string) => `${ROOT}/${file}`;

function withTempDir<T>(run: (dir: string) => T): T {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-integration-shards-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

type Shard = { phases: Record<string, string[]>; reports: Record<string, string[] | undefined> };

function writeShard(dir: string, index: number, shard: Shard) {
  const shardDir = path.join(dir, `integration-evidence-${index}`);
  mkdirSync(shardDir, { recursive: true });
  writeFileSync(
    path.join(shardDir, DISCOVERY_FILE),
    JSON.stringify({ root: ROOT, phases: shard.phases })
  );
  for (const [phase, files] of Object.entries(shard.reports)) {
    if (files === undefined) continue;
    writeFileSync(
      path.join(shardDir, reportFile(phase)),
      JSON.stringify({ testResults: files.map((file) => ({ name: abs(file) })) })
    );
  }
}

const PHASES = {
  parallel: ['test/a.integration.test.ts', 'test/b.integration.test.ts'],
  serial: ['test/c.integration.test.ts', 'test/d.integration.test.ts', 'test/e.integration.test.ts']
};

describe('heavy integration partition', () => {
  const all = readdirSync('test', { recursive: true, encoding: 'utf8' })
    .map((file) => `test/${file.split(path.sep).join('/')}`)
    .filter((file) => file.endsWith('.integration.test.ts'))
    .sort();
  const heavy = [...HEAVY_INTEGRATION_FILES].sort();
  const perPr = all.filter((file) => !heavy.includes(file));

  it('lists only existing, unique, serial-phase integration files', () => {
    expect(new Set(heavy).size).toBe(heavy.length);
    expect(heavy.filter((file) => !all.includes(file))).toEqual([]);
    expect(heavy.filter((file) => PARALLEL_INTEGRATION_FILES.includes(file))).toEqual([]);
  });

  it('splits every discovered file between nightly and per-PR runs exactly once', () => {
    expect(perPr.filter((file) => heavy.includes(file))).toEqual([]);
    expect([...heavy, ...perPr].sort()).toEqual(all);
    expect(perPr.length).toBeGreaterThan(0);
  });

  it('accepts only the skip and only modes', () => {
    expect(heavyMode(undefined)).toBeUndefined();
    expect(heavyMode('')).toBeUndefined();
    expect(heavyMode('skip')).toBe('skip');
    expect(heavyMode('only')).toBe('only');
    expect(() => heavyMode('yes')).toThrow(/INTEGRATION_HEAVY/);
  });
});

describe('integration shard phases and reports', () => {
  it('mirrors the launcher phases and report names, including the serial rollback', () => {
    expect(INTEGRATION_SHARDS).toBe(2);
    expect(phasesFor({})).toEqual(['parallel', 'serial']);
    expect(phasesFor({ INTEGRATION_SERIAL: '1' })).toEqual(['all']);
    expect(reportFile('parallel')).toBe('integration-report.parallel.json');
    expect(reportFile('serial')).toBe('integration-report.serial.json');
    expect(reportFile('all')).toBe('integration-report.json');
  });
});

type ListRun = (
  command: string,
  args: string[],
  options: { stdio: 'inherit'; env: Record<string, string | undefined> }
) => { status: number | null };

describe('integration discovery', () => {
  const lister = (byPhase: Record<string, string[]>, status = 0) =>
    vi.fn<ListRun>((_command, args, options) => {
      const out = args.find((arg) => arg.startsWith('--json='))?.slice('--json='.length) ?? '';
      const phase = options.env.INTEGRATION_PHASE ?? 'all';
      if (status === 0) {
        writeFileSync(
          out,
          JSON.stringify((byPhase[phase] ?? []).map((file) => ({ file: abs(file) })))
        );
      }
      return { status };
    });

  it('lists every phase unsharded and stores sorted repo-relative paths', () => {
    const run = lister({ parallel: [...PHASES.parallel].reverse(), serial: PHASES.serial });
    expect(discover({ env: { INTEGRATION_PHASE: 'serial' }, root: ROOT, run })).toEqual({
      root: ROOT,
      phases: PHASES
    });
    expect(run).toHaveBeenCalledTimes(2);
    for (const [, args] of run.mock.calls) {
      expect(args).toEqual(
        expect.arrayContaining(['list', '--filesOnly', 'vitest.integration.config.ts'])
      );
      expect(args.some((arg) => arg.startsWith('--shard'))).toBe(false);
    }
  });

  it('lists one unphased run under the serial rollback', () => {
    const run = lister({ all: [...PHASES.parallel, ...PHASES.serial] });
    const result = discover({
      env: { INTEGRATION_SERIAL: '1', INTEGRATION_PHASE: 'parallel' },
      root: ROOT,
      run
    });
    expect(Object.keys(result.phases)).toEqual(['all']);
    expect(run.mock.calls[0]?.[2].env.INTEGRATION_PHASE).toBeUndefined();
  });

  it('fails on a listing error or an empty discovery', () => {
    expect(() => discover({ env: {}, root: ROOT, run: lister({}, 1) })).toThrow(
      /vitest list failed/
    );
    expect(() => discover({ env: {}, root: ROOT, run: lister({}) })).toThrow(/no test files/);
  });
});

describe('integration shard coverage', () => {
  const split = {
    1: { parallel: ['test/a.integration.test.ts'], serial: ['test/c.integration.test.ts'] },
    2: {
      parallel: ['test/b.integration.test.ts'],
      serial: ['test/d.integration.test.ts', 'test/e.integration.test.ts']
    }
  };

  it('accepts shards that run every discovered file exactly once', () => {
    withTempDir((dir) => {
      writeShard(dir, 1, { phases: PHASES, reports: split[1] });
      writeShard(dir, 2, { phases: PHASES, reports: split[2] });
      expect(verify(dir)).toBe(
        'Integration shards cover every discovered file exactly once (2 shards, parallel=2, serial=3)'
      );
    });
  });

  it('rejects a file no shard ran, including a newly added one', () => {
    withTempDir((dir) => {
      const phases = { ...PHASES, serial: [...PHASES.serial, 'test/new.integration.test.ts'] };
      writeShard(dir, 1, { phases, reports: split[1] });
      writeShard(dir, 2, { phases, reports: split[2] });
      expect(() => verify(dir)).toThrow(/missing: test\/new\.integration\.test\.ts/);
    });
  });

  it('rejects a file run by two shards or outside discovery', () => {
    withTempDir((dir) => {
      writeShard(dir, 1, {
        phases: PHASES,
        reports: {
          ...split[1],
          serial: ['test/c.integration.test.ts', 'test/d.integration.test.ts']
        }
      });
      writeShard(dir, 2, { phases: PHASES, reports: split[2] });
      expect(() => verify(dir)).toThrow(/test\/d\.integration\.test\.ts ran in/);
    });
    withTempDir((dir) => {
      writeShard(dir, 1, {
        phases: PHASES,
        reports: {
          ...split[1],
          parallel: ['test/a.integration.test.ts', 'test/z.integration.test.ts']
        }
      });
      writeShard(dir, 2, { phases: PHASES, reports: split[2] });
      expect(() => verify(dir)).toThrow(/unexpected: test\/z\.integration\.test\.ts/);
    });
  });

  it('rejects a missing shard, a missing phase report or disagreeing discovery', () => {
    withTempDir((dir) => {
      writeShard(dir, 1, { phases: PHASES, reports: split[1] });
      expect(() => verify(dir)).toThrow(/Missing .*integration-evidence-2/);
    });
    withTempDir((dir) => {
      writeShard(dir, 1, { phases: PHASES, reports: split[1] });
      writeShard(dir, 2, { phases: PHASES, reports: { ...split[2], serial: undefined } });
      expect(() => verify(dir)).toThrow(/Missing .*integration-report\.serial\.json/);
    });
    withTempDir((dir) => {
      writeShard(dir, 1, { phases: PHASES, reports: split[1] });
      writeShard(dir, 2, {
        phases: { ...PHASES, parallel: ['test/a.integration.test.ts'] },
        reports: split[2]
      });
      expect(() => verify(dir)).toThrow(/different integration file set/);
    });
  });

  it('rejects unknown commands', () => {
    expect(() => main(['nope'])).toThrow(/Usage/);
  });
});
